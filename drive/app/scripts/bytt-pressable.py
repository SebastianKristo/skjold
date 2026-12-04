#!/usr/bin/env python3
"""Bytter Pressable fra react-native med trykkflaten i src/components/Trykk.tsx (fjærende krymping og dunk), som i Skjold Musikk.
Trygt å kjøre flere ganger. Kjør fra app/: python3 scripts/bytt-pressable.py"""
import os, re, sys
rot = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
trykk = os.path.join(rot, 'src', 'components', 'Trykk')
endret = 0
for mappe in ('src', 'app'):
    for d, _, filer in os.walk(os.path.join(rot, mappe)):
        for f in filer:
            if not f.endswith('.tsx'):
                continue
            sti = os.path.join(d, f)
            if os.path.abspath(sti).startswith(trykk):
                continue
            t = open(sti).read()
            m = next((x for x in re.finditer(r"import \{([^}]*)\} from 'react-native';", t)
                      if 'Pressable' in [y.strip() for y in x.group(1).split(',')]), None)
            if not m:
                continue
            navn = [x.strip() for x in m.group(1).split(',') if x.strip()]
            rest = [x for x in navn if x != 'Pressable']
            ny = f"import {{ {', '.join(rest)} }} from 'react-native';" if rest else ''
            rel = os.path.relpath(trykk, d)
            if not rel.startswith('.'):
                rel = './' + rel
            ny += f"\nimport {{ Pressable }} from '{rel}';"
            t = t[:m.start()] + ny.lstrip('\n') + t[m.end():]
            open(sti, 'w').write(t)
            endret += 1
print('endret', endret, 'filer')
