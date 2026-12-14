"""Extract the building directory from the University's Parkville campus map PDF.

Usage: python tools/extract_directory.py <parkville_map.pdf> data/directory.json
Needs `pdftotext` (poppler-utils).
"""
import json, re, subprocess, sys

pdf, out = sys.argv[1], sys.argv[2]
text = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True).stdout
pat = re.compile(r'(P?\d{3})\s+([A-V]\d{1,2})\s+([A-Z][^\n]*?)(?=\s{2,}P?\d{3}\s+[A-V]\d|\s{3,}|$)')
d = {}
for line in text.split('\n'):
    for m in pat.finditer(line):
        num, grid, name = m.group(1).lstrip('P'), m.group(2), m.group(3).strip()
        e = d.setdefault(num, {'grid': grid, 'building': None, 'inside': []})
        low = name.lower()
        is_building_name = m.start() > 780  # right-hand "University Buildings" column
        if is_building_name and not e['building']:
            e['building'] = name
        else:
            if 'librar' in low:
                tag = 'Library'
            elif any(k in low for k in ('gallery', 'museum', 'treasury', 'mpavilion')):
                tag = 'Gallery / museum'
            elif any(k in low for k in ('theatre', 'hall', 'amphitheatre')):
                tag = 'Venue'
            else:
                tag = 'School / faculty'
            e['inside'].append({'name': name, 'tag': tag})
json.dump(d, open(out, 'w'), indent=1, ensure_ascii=False)
print(len(d), 'entries')
