"""Rebuild the offline WLED WebAssembly engine. Needs Python, Node and Zig 0.14.1."""
import hashlib, json, os, re, shutil, subprocess, tempfile, tarfile, pathlib, urllib.request
from pathlib import Path

root=Path(__file__).resolve().parent.parent
out=root/'src/firmware'
zig=os.getenv("ZIG","zig")
def download(url,digest):
    raw=urllib.request.urlopen(url).read()
    if hashlib.sha256(raw).hexdigest()!=digest: raise ValueError(url)
    return raw

def build(tmp):
    archive=tmp/'sim.tgz'
    archive.write_bytes(download('https://codeload.github.com/MeowScript-LLC/fx-eupl-src/tar.gz/refs/tags/web-simulator-1.0.6','9a7d4b850a8cbbb2e58faf447e4f3e322f1102f862cd66a55229df45efa13d98'))
    with tarfile.open(archive) as tar:
        for member in tar:
            if member.isfile() and (tmp/member.name).resolve().is_relative_to(tmp.resolve()):
                tar.extract(member,tmp)
    sim=tmp/'fx-eupl-src-web-simulator-1.0.6/web-simulator'
    engine=sim/'tools/sim-engine'
    src=engine/'src'
    for name in ['NOTICE','palettes.tsv','LICENSE','GPL-2.0.txt','FDL-1.2.txt']:
        shutil.copy(engine/name,root/'firmware'/name)
    # Read the actual effect registration and slider strings, including optional builds.
    def firmware(name,digest):
        return download('https://raw.githubusercontent.com/wled/WLED/v16.0.1/wled00/'+name,digest).decode()
    cpp=firmware('FX.cpp','603972be73b5854edd9823b641b578d7387a337a2e528c344c27c206ec9c866f')
    h=firmware('FX.h','82a882aec77a92d790197e95c52949d4dc30f5cfce626c71053eb70cedf8d5e8')
    fxfn=firmware('FX_fcn.cpp','b7690f2b4633f13f2a46ffbf3c7283bfdcd0b878039a49f3484c39589012f59a')
    ids=dict(re.findall(r'^#define (FX_MODE_\w+)\s+(\d+)',h,re.M))
    definitions=dict(re.findall(r'const char (_data_FX_MODE_\w+)\[\] PROGMEM\s*=\s*"([^"]*)"',cpp))
    registry={0:definitions['_data_FX_MODE_STATIC']}
    for key,name in re.findall(r'^\s*addEffect\((FX_MODE_\w+),.*?,\s*(\w+)\);',cpp,re.M):
        registry[int(ids[key])]=definitions[name]
    palettes=json.loads(re.search(r'JSON_palette_names.*?R"=====\((.*?)\)====="',fxfn,re.S)[1])
    assert len(registry)==216 and len(palettes)==72
    (out/'registry.json').write_text(json.dumps(dict(effects=sorted(registry.items()),palettes=palettes),indent=2)+'\n')
    # LED Lodge changes (2026-12-14): allow a 2,500 LED chain and a padded grid.
    # Copy Segment reads the selected source's previous frame from the global buffer.
    service=src/'sim_service.cpp'
    code=service.read_text().replace('w * h > 1024','w * h > 4096')
    code=code.replace('static int start(', 'static uint32_t *input() {return strip._pixels;}\n  static int start(')
    code+='\nextern "C" EXPORT(input) uint32_t *sim_input(){return SimAccess::input();}\n'
    service.write_text(code)
    # Leave the source tag's palette substitutions intact.
    files='FX FX_fcn FX_2Dfcn FXparticleSystem colors palettes wled_math util_excerpt src/dependencies/fastled_slim/fastled_slim sim_service sim_libc'.split()
    flags='-target wasm32-freestanding -std=gnu++17 -Os -g0 -flto -fno-exceptions -fno-rtti -fno-builtin -fno-threadsafe-statics -fno-ident -nostdinc -nostdlib -Ishim -Isrc -w -DWLED_PS_DONT_REPLACE_FX'.split()
    objs=[]
    for f in files:
        obj=tmp/(Path(f).name+'.o')
        subprocess.run([zig,'c++',*flags,'-c','src/'+f+'.cpp','-o',obj],cwd=engine,check=True)
        objs.append(obj)
    subprocess.run([zig,'wasm-ld',*'--no-entry --gc-sections --strip-all --lto-O2 -O2 -z stack-size=131072 --export=__wasm_call_ctors --export-memory --allow-undefined-file=imports.txt'.split(),*objs,'-o',out/'effects.wasm'],cwd=engine,check=True)

with tempfile.TemporaryDirectory() as d:
    build(Path(d))
