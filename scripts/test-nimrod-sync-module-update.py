import base64, datetime as dt, importlib.util, pathlib, unittest, tempfile, os
from unittest.mock import patch
from zoneinfo import ZoneInfo
p=pathlib.Path(__file__).with_name("nimrod-sync-module-update.py")
spec=importlib.util.spec_from_file_location("sync_deploy",p); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
def fixture(v): return {n:(f'{{"id":"nimrod-sync","version":"{v}"}}'.encode() if n=="module.json" else n.encode()) for n in m.FILES}
class ModuleUpdate(unittest.TestCase):
 def test_window(self):
  z=ZoneInfo("America/Sao_Paulo")
  for hour in (0,3,5,18,23): self.assertFalse(m.in_window(dt.datetime(2027,1,1,hour,tzinfo=z)))
  self.assertTrue(m.in_window(dt.datetime(2027,1,1,4,tzinfo=z)))
 def test_hash_and_metadata(self):
  b=b'hello'; entry={"path":"file","type":"file","encoding":"base64","content":base64.b64encode(b).decode(),"size":len(b),"sha":m.blob_sha(b)}
  self.assertEqual(m.decode_file(entry,"file"),b);entry["sha"]="0"*40
  with self.assertRaises(ValueError):m.decode_file(entry,"file")
 def test_package_uses_github_contents_endpoint(self):
  revision="a"*40; payload=fixture("4.3.0")
  expected=[f"contents/foundry-module/nimrod-sync/{name}?ref={revision}" for name in m.FILES]
  def response(endpoint):
   self.assertIn(endpoint,expected)
   path=endpoint.removeprefix("contents/").split("?ref=")[0]
   data=payload[path.rsplit("/",1)[1]]
   return {"path":path,"type":"file","encoding":"base64","content":base64.b64encode(data).decode(),"size":len(data),"sha":m.blob_sha(data)}
  with patch.object(m,"api",side_effect=response) as api:
   self.assertEqual(m.package(revision),payload)
   self.assertEqual([call.args[0] for call in api.call_args_list],expected)
 def test_preserve_unrelated_local_files(self):
  old=fixture("4.3.0");new=fixture("4.3.1");new["currency.js"]=b"new";live=dict(old);live["collector.js"]=b"local"
  self.assertEqual(set(m.planned_files(old,new,live)),{"currency.js","module.json"})
 def test_reject_divergent_modified_file(self):
  old=fixture("4.3.0");new=fixture("4.3.1");new["currency.js"]=b"new";live=dict(old);live["currency.js"]=b"local"
  with self.assertRaisesRegex(RuntimeError,"Local module changes"):m.planned_files(old,new,live)
 def test_accept_format_only_manifest_difference(self):
  old=fixture("4.3.0");new=fixture("4.3.1");new["currency.js"]=b"new";live=dict(old)
  live["module.json"]=b'{ "version": "4.3.0", "id": "nimrod-sync" }'
  self.assertEqual(set(m.planned_files(old,new,live)),{"currency.js","module.json"})
 def test_reject_meaningful_manifest_difference(self):
  old=fixture("4.3.0");new=fixture("4.3.1");live=dict(old)
  live["module.json"]=b'{"id":"nimrod-sync","version":"4.3.0","description":"local"}'
  with self.assertRaisesRegex(RuntimeError,"Local module changes"):m.planned_files(old,new,live)
 def test_reject_duplicate_manifest_key(self):
  old=fixture("4.3.0");new=fixture("4.3.1");live=dict(old)
  live["module.json"]=b'{"id":"other","id":"nimrod-sync","version":"4.3.0"}'
  with self.assertRaisesRegex(RuntimeError,"Local module changes"):m.planned_files(old,new,live)
 def test_version_increase_required(self):
  old=fixture("4.3.0");new=dict(old);new["currency.js"]=b"new"
  with self.assertRaisesRegex(RuntimeError,"version must increase"):m.planned_files(old,new,old)
 def test_already_applied(self):
  old=fixture("4.3.0");new=fixture("4.3.1");new["currency.js"]=b"new"
  self.assertEqual(m.planned_files(old,new,new),[])
 def apply_fixture(self, fail=False):
  with tempfile.TemporaryDirectory() as d:
   root=pathlib.Path(d);state=root/"state";state.mkdir();target=root/"previous";target.mkdir();live=root/"nimrod-sync"
   deployed="a"*40; (state/"last-success").write_text(deployed+"\n")
   old=fixture("4.3.0");new=fixture("4.3.1");new["currency.js"]=b"new"
   for n,v in old.items():(target/n).write_bytes(v)
   (target/"local.txt").write_text("keep")
   try: live.symlink_to(target,target_is_directory=True)
   except OSError as exc:self.skipTest("Symlinks unavailable: "+str(exc))
   with patch.multiple(m,STATE=state,MODULE_STATE=state/"sync",LIVE=live),patch.object(m,"current_revision",return_value=deployed),patch.object(m,"verified_release"),patch.object(m,"in_window",return_value=True),patch.object(m,"idle",return_value=True),patch.object(m,"package",side_effect=lambda rev:old if rev==m.INITIAL_REVISION else new),patch.object(m,"served_file",side_effect=lambda n:b"incorrect" if fail else (live/n).read_bytes()):
    if fail:
     with self.assertRaisesRegex(RuntimeError,"not serving"):m.main()
     self.assertEqual(live.resolve(),target.resolve());self.assertFalse((state/"sync/last-success").exists())
    else:
     m.main();self.assertEqual((live/"currency.js").read_bytes(),b"new");self.assertEqual((live/"local.txt").read_text(),"keep");self.assertEqual((state/"sync/last-success").read_text().strip(),deployed)
 def test_switch_preserves_unrelated_local_files(self):self.apply_fixture()
 def test_static_check_failure_restores_old_link(self):self.apply_fixture(fail=True)
if __name__=="__main__":unittest.main()
