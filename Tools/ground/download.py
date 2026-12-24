"""Download the public ground inputs to a temporary work directory."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import urllib.request

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('destination',type=Path)
parser.add_argument('--accept-updates',action='store_true',help='Use the current published City and airport files if updated.')
args = parser.parse_args()
args.destination.mkdir(exist_ok=True,parents=True)
sources = json.loads(Path(__file__).with_name('sources.json').read_text())
for name,meta in sources.items():
    dest = args.destination/name
    if not dest.exists():
        print('Downloading',name,flush=True)
        temp = dest.with_suffix(dest.suffix+'.tmp')
        with urllib.request.urlopen(meta['url'],timeout=240) as response, temp.open('wb') as output:
            shutil.copyfileobj(response,output)
        temp.replace(dest)
    with dest.open('rb') as stream:
        digest = hashlib.file_digest(stream,'sha256').hexdigest()
    if digest != meta['sha256']:
        print(f'{name} changed. Current SHA-256 {digest}')
        if not args.accept_updates:
            raise SystemExit('Verify the updated source and run with --accept-updates, or restore the original input.')
    print(name,'OK')
