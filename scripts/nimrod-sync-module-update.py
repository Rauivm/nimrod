#!/usr/bin/env python3
"""Apply verified Nimrod Sync module changes after the 04:00 hub deployment.
No Foundry world data, settings or service restart is involved.
"""
import base64
import datetime as dt
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from zoneinfo import ZoneInfo

REPO="Rauivm/nimrod"
BRANCH="sprint-5-taverna"
INITIAL_REVISION="5fba2205405a3a133b11cb30ade30faede068bd1"
FILES=("collector.js","currency.js","currencyIdentity.js","currencyPanel.js","module.json","nimrod-sync.js")
HOME=pathlib.Path.home()
STATE=HOME/".local/state/nimrod/auto-deploy"
MODULE_STATE=STATE/"foundry-sync"
LIVE=pathlib.Path(os.environ.get("NIMROD_SYNC_MODULE_DIR",str(HOME/"shared/foundry-demo-data/Data/modules/nimrod-sync")))
FOUNDRY="http://127.0.0.1:30001"
ROOT=pathlib.Path("/opt/nimrod")
TZ=ZoneInfo("America/Sao_Paulo")
SHA=re.compile(r"[0-9a-f]{40}\Z")

def in_window(now=None):
    return (now or dt.datetime.now(TZ)).astimezone(TZ).hour==4

def api(path):
    url=f"https://api.github.com/repos/{REPO}/{path}"
    req=urllib.request.Request(url,headers={"Accept":"application/vnd.github+json","User-Agent":"nimrod-sync-pull"})
    with urllib.request.urlopen(req,timeout=30) as response:
        if not response.geturl().startswith("https://api.github.com/"):
            raise RuntimeError("Unexpected GitHub API destination")
        return json.load(response)

def blob_sha(data):
    return hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()

def decode_file(obj, expected):
    if obj.get("path")!=expected or obj.get("type")!="file" or obj.get("encoding")!="base64":
        raise ValueError("Unexpected GitHub file metadata")
    data=base64.b64decode("".join(obj["content"].split()),validate=True)
    if len(data)!=obj.get("size") or blob_sha(data)!=obj.get("sha"):
        raise ValueError("Git blob integrity check failed")
    return data

def package(revision):
    if not SHA.fullmatch(revision): raise ValueError("Invalid revision")
    result={}
    for name in FILES:
        path=f"foundry-module/nimrod-sync/{name}"
        result[name]=decode_file(api("contents/"+path+"?ref="+revision),path)
    return result

def version(data):
    m=json.loads(data)
    v=m.get("version","")
    if m.get("id")!="nimrod-sync" or not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+",v):
        raise ValueError("Invalid Nimrod Sync manifest")
    return tuple(map(int,v.split(".")))

def same_file(name, left, right):
    if left==right:return True
    if name!="module.json":return False
    # The installed manifest may have different whitespace or key ordering.
    # Compare canonical JSON, not a relaxed field subset; real changes must still block.
    def strict_object(pairs):
        result={}
        for key,value in pairs:
            if key in result:raise ValueError("Duplicate manifest key")
            result[key]=value
        return result
    def canonical(data):
        return json.dumps(json.loads(data,object_pairs_hook=strict_object),sort_keys=True,separators=(",",":"))
    try:return canonical(left)==canonical(right)
    except (ValueError,UnicodeError):return False

def planned_files(base, proposed, installed):
    """Only replace files changed upstream and unchanged locally."""
    different=[name for name in FILES if not same_file(name,base[name],proposed[name])]
    conflicts=[name for name in different if not same_file(name,installed[name],base[name]) and not same_file(name,installed[name],proposed[name])]
    if conflicts:
        raise RuntimeError("Local module changes require review: "+", ".join(conflicts))
    before=version(installed["module.json"])
    after=version(proposed["module.json"])
    if not different:return []
    if before==after and all(same_file(name,installed[name],proposed[name]) for name in different):
        return []
    if after<=before:
        raise RuntimeError("Module version must increase before automatic publication")
    return different

def sql(query):
    args=["docker","compose","--project-directory",str(ROOT),"--env-file",str(ROOT/".env"),
          "-f",str(ROOT/"docker-compose.yml"),"exec","-T","db","sh","-c",
          'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$1"',
          "_",query]
    return subprocess.check_output(args,text=True,timeout=60).strip()

def idle():
    active=sql("SELECT count(*) FROM session_contexts WHERE released_at IS NULL;")
    recent=sql("SELECT count(*) FROM session_events WHERE occurred_at > now() - interval '2 minutes';")
    return active==recent=="0"

def current_revision():
    v=api(f"git/ref/heads/{BRANCH}")["object"]["sha"]
    if not SHA.fullmatch(v): raise ValueError("Invalid branch revision")
    return v

def verified_release(revision):
    tag="nimrod-auto-"+revision
    r=api("releases/tags/"+tag)
    if r.get("tag_name")!=tag or r.get("draft") or r.get("prerelease"):
        raise RuntimeError("Release is not published")
    obj=api("git/ref/tags/"+tag)["object"]
    if obj.get("type")!="commit" or obj.get("sha")!=revision:
        raise RuntimeError("Release tag does not identify verified commit")
    assets={a["name"] for a in r.get("assets",[]) if a.get("state")=="uploaded"}
    if not {"manifest.json","nimrod-images.tar.gz"}<=assets:
        raise RuntimeError("Verified hub artifacts missing")

def atomic_link(live, target):
    temp=live.parent/("."+live.name+"-incoming-"+str(os.getpid()))
    if temp.exists() or temp.is_symlink(): raise RuntimeError("Staging link already exists")
    os.symlink(target,temp)
    try: os.replace(temp,live)
    except BaseException:
        temp.unlink()
        raise

def served_file(name):
    url=f"{FOUNDRY}/modules/nimrod-sync/{name}"
    # Check the actual local Foundry response, not merely the file on disk.
    with urllib.request.urlopen(url,timeout=12) as response:
        if response.geturl()!=url: raise RuntimeError("Unexpected Foundry asset redirect")
        return response.read(2*1024*1024+1)

def main(check=False):
    if not check and not in_window():
        print("Outside the 04:00 Brasília window; Foundry module unchanged.")
        return
    installed_revision=STATE/"last-success"
    if not installed_revision.is_file():
        print("Waiting for the verified hub release to be deployed; module unchanged.")
        return
    deployed=installed_revision.read_text().strip()
    if not SHA.fullmatch(deployed) or deployed!=current_revision():
        print("Newest verified hub release has not been applied; module unchanged.")
        return
    verified_release(deployed)
    if not LIVE.is_symlink():
        raise RuntimeError("Foundry module is not a managed symbolic link; manual review required")
    actual=LIVE.resolve(strict=True)
    module_state_file=MODULE_STATE/"last-success"
    previous=module_state_file.read_text().strip() if module_state_file.exists() else INITIAL_REVISION
    if not SHA.fullmatch(previous): raise RuntimeError("Invalid baseline revision")
    if deployed==previous:
        print("Foundry Sync revision already applied.")
        return
    base=package(previous)
    proposed=package(deployed)
    installed={}
    for name in FILES:
        p=actual/name
        if p.is_symlink() or not p.is_file(): raise RuntimeError("Unexpected installed module file: "+name)
        installed[name]=p.read_bytes()
    changed=planned_files(base,proposed,installed)
    if check:
        print("Foundry Sync preflight:",", ".join(changed) or "no source changes")
        return
    if not changed:
        MODULE_STATE.mkdir(parents=True,exist_ok=True)
        temp=MODULE_STATE/"last-success.tmp"
        temp.write_text(deployed+"\n")
        os.replace(temp,module_state_file)
        print("No Nimrod Sync changes pending in this hub release.")
        return
    if not idle() or not in_window():
        print("An active table, recent events or an expired deployment window; module deferred.")
        return
    MODULE_STATE.mkdir(parents=True,exist_ok=True)
    stage=pathlib.Path(tempfile.mkdtemp(prefix=deployed[:12]+"-",dir=MODULE_STATE))/"nimrod-sync"
    # Retain the installed package and preserve unrelated local files in the staged copy.
    shutil.copytree(actual,stage,symlinks=True)
    for name in changed:
        (stage/name).write_bytes(proposed[name])
    for name in changed:
        if (stage/name).read_bytes()!=proposed[name]: raise RuntimeError("Staging integrity check failed")
    if not idle() or not in_window() or current_revision()!=deployed:
        print("Deployment conditions changed; module deferred.")
        return
    previous_target=os.readlink(LIVE)
    (stage.parent/"previous-link").write_text(previous_target+"\n")
    switched=False
    try:
        atomic_link(LIVE,str(stage))
        switched=True
        for name in set(changed)|{"module.json"}:
            if served_file(name)!=(stage/name).read_bytes():
                raise RuntimeError("Foundry is not serving updated module file: "+name)
        temp=MODULE_STATE/"last-success.tmp"
        temp.write_text(deployed+"\n")
        os.replace(temp,module_state_file)
    except BaseException:
        if switched:atomic_link(LIVE,previous_target)
        raise
    print("Nimrod Sync installed and static files verified. Players must refresh Foundry to load the update.")

if __name__=="__main__":
    if len(sys.argv)>2 or (len(sys.argv)==2 and sys.argv[1]!="--check"):
        sys.exit("Usage: nimrod-sync-module-update [--check]")
    import fcntl
    STATE.mkdir(parents=True,exist_ok=True)
    with (STATE/"deploy.lock").open("a") as lock:
        try: fcntl.flock(lock.fileno(),fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            print("Another Nimrod deployment is running; module skipped.")
            sys.exit(0)
        main(len(sys.argv)==2)
