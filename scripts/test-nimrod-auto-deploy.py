"""Offline simulation: all network and Docker commands are mocked; no real services."""
import json
import os
import pathlib
import subprocess
import tempfile
import unittest
import hashlib

SCRIPT=pathlib.Path(__file__).with_name("nimrod-auto-deploy.sh").resolve()
SHA="a"*40
SHORT=SHA[:12]
BE="sha256:"+"b"*64
FE="sha256:"+"c"*64
OLD_BE="sha256:"+"d"*64
OLD_FE="sha256:"+"e"*64
ARCHIVE=b"synthetic test archive"
MOCK_CURL=r'''
import sys,os,json,pathlib
args=sys.argv[1:]; url=next(x for x in args if x.startswith(("https://","http://")))
out=args[args.index("-o")+1] if "-o" in args else None
sha=os.environ["MOCK_SHA"]; tag="nimrod-auto-"+sha
def emit(data):
 if isinstance(data,str):data=data.encode()
 if out:
  if out!="/dev/null": pathlib.Path(out).write_bytes(data)
 else:sys.stdout.buffer.write(data)
if "/git/ref/heads/" in url: emit(json.dumps({"object":{"sha":sha}}))
elif "/releases/tags/" in url:
 if os.getenv("MOCK_NO_RELEASE")=="1":emit("{}");print("404")
 else:
  emit(json.dumps({"tag_name":tag,"draft":False,"prerelease":False,"assets":[{"name":n,"state":"uploaded","browser_download_url":"https://github.com/Rauivm/nimrod/releases/download/"+tag+"/"+n} for n in ["manifest.json","nimrod-images.tar.gz"]]}));print("200")
elif url.endswith("/manifest.json"):emit(os.environ["MOCK_MANIFEST"])
elif url.endswith("/nimrod-images.tar.gz"):emit(b"wrong" if os.getenv("MOCK_CORRUPT")=="1" else b"synthetic test archive")
elif url.endswith("/api/health"):emit('{"status":"ok"}')
elif url.endswith("/api/me"):print("401")
elif url.endswith(".js"):emit("safe")
elif url.endswith("/"):emit('<script src="/assets/test.js"></script>')
else:sys.exit(1)
'''
MOCK_DOCKER=r'''
import sys,os,pathlib
a=sys.argv[1:]; state=pathlib.Path(os.environ["MOCK_STATE"]); log=pathlib.Path(os.environ["MOCK_LOG"])
with log.open("a") as f:f.write(" ".join(a)+"\n")
sha=os.environ["MOCK_SHA"]
old=["sha256:"+"d"*64,"sha256:"+"e"*64];new=["sha256:"+"b"*64,"sha256:"+"c"*64]
mode=state.read_text() if state.exists() else "old"
if a[0]=="compose":
 if "ps" in a:print(a[-1]+"-container")
 elif "exec" in a:
  if "psql" in " ".join(a):
   sql=a[-1]
   if "session_contexts" in sql:print(os.getenv("MOCK_ACTIVE","0"))
   elif "session_events" in sql:print("0")
   elif "_migrations" in sql:print("001.sql")
  elif "pg_dump" in " ".join(a):print("synthetic dump")
  elif "pg_restore" in a:print("synthetic contents")
  elif "nginx" in a:pass
 elif "up" in a:
  rollback=any("compose.rollback.yml" in x for x in a)
  if not rollback and os.getenv("MOCK_UP_FAIL")=="1":state.write_text("new");sys.exit(1)
  state.write_text("old" if rollback else "new")
else:
 if a[:2]==["image","inspect"]:
  if "revision" in a[3]:print(sha)
  else:print(new[0] if "backend" in a[-1] else new[1])
 elif a[0]=="inspect":
  if ".State.Running" in a[2]: print("true")
  elif ".Image" in a[2]: print((new if mode=="new" else old)[0 if "backend" in a[-1] else 1])
  else:print(sha if mode=="new" else "old")
 elif a[0]=="run": print("001.sql" if os.getenv("MOCK_MIGRATION")!="1" else "002.sql")
 elif a[0] in ("tag","load"):pass
'''
class PullDeploy(unittest.TestCase):
 def run_case(self,**settings):
  with tempfile.TemporaryDirectory(prefix="nimrod-deploy-test-") as td:
   root=pathlib.Path(td); app=root/"app";app.mkdir();(app/"docker-compose.yml").write_text("services: {}");(app/".env").write_text("fixture")
   bin=root/"bin";bin.mkdir(); log=root/"docker.log"; state=root/"deployment";mockstate=root/"mockstate"
   for name,code in (("curl",MOCK_CURL),("docker",MOCK_DOCKER)):
    p=bin/name;p.write_text("#!/usr/bin/env python3\n"+code);p.chmod(0o755)
   clock=bin/"date";clock.write_text('''#!/bin/sh
if [ "$1" = +%H ]; then printf '%s\\n' "${MOCK_HOUR:-04}"; else exec /usr/bin/date "$@"; fi
''');clock.chmod(0o755)
   # Fail if the fixture accidentally reaches real network/Docker; both are shadowed.
   df=bin/"df";df.write_text("#!/bin/sh\nprintf 'Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 100000000 1000 90000000 1%% /\\n'\n");df.chmod(0o755)
   env=os.environ.copy()
   manifest={"revision":SHA,"branch":"sprint-5-taverna","architecture":"linux/amd64","archive":"nimrod-images.tar.gz","archiveSha256":hashlib.sha256(ARCHIVE).hexdigest(),"backendImageId":BE,"frontendImageId":FE}
   env.update({"PATH":str(bin)+os.pathsep+env["PATH"],"NIMROD_ROOT":str(app),"NIMROD_DEPLOY_STATE":str(state),"MOCK_SHA":SHA,"MOCK_LOG":str(log),"MOCK_STATE":str(mockstate),"MOCK_MANIFEST":json.dumps(manifest)})
   args=settings.pop("args",[])
   env.update(settings)
   p=subprocess.run(["bash",str(SCRIPT),*args],env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=45)
   return p.returncode,p.stdout,log.read_text() if log.exists() else "",mockstate.read_text() if mockstate.exists() else "old",(state/"last-success").exists(),(state/"failed-revision").exists()
 def test_preflight_does_not_change_containers(self):
  code,out,log,mode,success,failed=self.run_case(args=["--check"])
  self.assertEqual(code,0,out);self.assertIn("Preflight OK",out);self.assertNotIn(" up ",log);self.assertEqual(mode,"old")
 def test_outside_brasilia_window(self):
  for hour in ("18","23","00","03","05","12"):
   with self.subTest(hour=hour):
    code,out,log,mode,success,failed=self.run_case(MOCK_HOUR=hour)
    self.assertEqual(code,0,out);self.assertIn("Outside the 04:00",out);self.assertEqual(log,"");self.assertEqual(mode,"old")
 def test_active_game_defers(self):
  code,out,log,mode,success,failed=self.run_case(MOCK_ACTIVE="1")
  self.assertEqual(code,0,out);self.assertIn("postponed",out);self.assertNotIn(" up ",log)
 def test_no_release_defers(self):
  code,out,log,mode,success,failed=self.run_case(MOCK_NO_RELEASE="1")
  self.assertEqual(code,0,out);self.assertIn("Waiting for CI release",out);self.assertNotIn(" up ",log)
 def test_verified_release(self):
  code,out,log,mode,success,failed=self.run_case()
  self.assertEqual(code,0,out);self.assertEqual(mode,"new");self.assertTrue(success);self.assertFalse(failed);self.assertIn("Published and verified",out)
 def test_corrupt_archive(self):
  code,out,log,mode,success,failed=self.run_case(MOCK_CORRUPT="1")
  self.assertNotEqual(code,0,out);self.assertIn("hash mismatch",out);self.assertNotIn("load -i",log);self.assertEqual(mode,"old")
 def test_migration_review(self):
  code,out,log,mode,success,failed=self.run_case(MOCK_MIGRATION="1")
  self.assertNotEqual(code,0,out);self.assertIn("manual migration review",out);self.assertNotIn(" up ",log);self.assertTrue(failed)
 def test_rollback_on_failed_restart(self):
  code,out,log,mode,success,failed=self.run_case(MOCK_UP_FAIL="1")
  self.assertNotEqual(code,0,out);self.assertEqual(mode,"old");self.assertTrue(failed);self.assertIn("Previous release restored",out);self.assertNotIn("pg_restore -d",log)
if __name__=="__main__":unittest.main()
