#!/usr/bin/env python3
"""Fetches Node.js for Android (built by the Termux project) and renames its libraries so Android will ship them.
Usage: engine.py <arm64-v8a|x86_64> <output folder> <cache folder>. Needs dpkg-deb and patchelf."""
import hashlib, os, re, shutil, subprocess, sys, urllib.request
abi, out, cache = sys.argv[1:4]; arch = {'arm64-v8a': 'aarch64', 'x86_64': 'x86_64'}[abi]; repo = 'https://packages.termux.dev/apt/termux-main/'; tree = f'{cache}/{arch}'
os.makedirs(tree, exist_ok=True)
index = urllib.request.urlopen(f'{repo}dists/stable/main/binary-{arch}/Packages').read().decode(); packages = {}
for block in index.split('\n\n'):
    d = dict(re.findall(r'^([\w-]+): (.*)$', block, re.M))
    if d: packages[d['Package']] = d
for name in ['termux-licenses', 'nodejs-lts', 'libc++', 'openssl', 'zlib', 'c-ares', 'libicu', 'libsqlite']:
    p = packages[name]; f = f"{cache}/{os.path.basename(p['Filename'])}"
    if not os.path.exists(f):
        with open(f + '.part', 'wb') as o: o.write(urllib.request.urlopen(repo + p['Filename']).read())
        os.rename(f + '.part', f)
    if hashlib.sha256(open(f, 'rb').read()).hexdigest() != p['SHA256']: os.remove(f); sys.exit(f'{name}: the download is damaged')
    subprocess.run(['dpkg-deb', '-x', f, tree], check=True); print(name, p['Version'])
usr = f'{tree}/data/data/com.termux/files/usr'; lib = f'{out}/lib/{abi}'; shutil.rmtree(lib, ignore_errors=True); os.makedirs(lib)
needed = lambda f: re.findall(r'NEEDED.*\[(.*)\]', subprocess.check_output(['readelf', '-d', f], text=True))
# Android only unpacks files called lib*.so, so libssl.so.4 becomes libst_ssl.so, and so on.
short = lambda so: 'libst_' + re.sub(r'^lib|\.so.*$', '', so).replace('+', 'p') + '.so'
todo, names = [f'{usr}/bin/node'], {}; shutil.copy(todo[0], f'{lib}/libnode.so'); files = {'libnode.so': f'{lib}/libnode.so'}
while todo:
    for so in needed(todo.pop()):
        if so in names or not os.path.exists(f'{usr}/lib/{so}'): continue
        names[so] = short(so); shutil.copy(os.path.realpath(f'{usr}/lib/{so}'), f'{lib}/{names[so]}'); files[names[so]] = f'{lib}/{names[so]}'; todo.append(f'{usr}/lib/{so}')
for n, f in files.items():
    os.chmod(f, 0o755); a = [] if n == 'libnode.so' else ['--set-soname', n]
    for so in needed(f):
        if so in names: a += ['--replace-needed', so, names[so]]
    subprocess.run([os.environ.get('PATCHELF', 'patchelf'), '--page-size', '16384', *a, '--set-rpath', '$ORIGIN', f], check=True)
lic = f'{out}/assets/licenses'; os.makedirs(lic, exist_ok=True)
for d in os.listdir(f'{usr}/share/doc'):
    for n in ('copyright', 'LICENSE'):
        if os.path.exists(f'{usr}/share/doc/{d}/{n}'): shutil.copy(os.path.realpath(f'{usr}/share/doc/{d}/{n}'), f'{lic}/{d}.txt')
