"""Download the Overture Maps (OpenStreetMap-derived) data for both campuses.

Usage: python tools/fetch_overture.py <theme> <type> <out.parquet>
e.g.   python tools/fetch_overture.py buildings building raw/building.parquet

Reads straight from Overture's public S3 bucket with pyarrow; only row groups
that overlap the campus bounding boxes are downloaded.
"""
import sys, os, time
import pyarrow.dataset as ds
import pyarrow.fs as pfs, pyarrow.compute as pc, pyarrow.parquet as pq
from urllib.parse import urlparse
proxy = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
kw = {}
if proxy:
    p = urlparse(proxy)
    kw['proxy_options'] = {'scheme': p.scheme, 'host': p.hostname, 'port': p.port,
                           **({'username': p.username, 'password': p.password} if p.username else {})}
s3 = pfs.S3FileSystem(anonymous=True, region='us-west-2', **kw)
theme,typ,out=sys.argv[1],sys.argv[2],sys.argv[3]
boxes=[(144.950,-37.8115,144.974,-37.7840),(144.957,-37.8315,144.977,-37.8165)]
d=ds.dataset(f'overturemaps-us-west-2/release/2026-11-18.0/theme={theme}/type={typ}/',filesystem=s3,format='parquet')
f=None
for (x0,y0,x1,y1) in boxes:
  e=(pc.field('bbox','xmin')<x1)&(pc.field('bbox','xmax')>x0)&(pc.field('bbox','ymin')<y1)&(pc.field('bbox','ymax')>y0)
  f=e if f is None else f|e
t=time.time()
tb=d.to_table(filter=f)
print(tb.num_rows, time.time()-t)
pq.write_table(tb,out)
