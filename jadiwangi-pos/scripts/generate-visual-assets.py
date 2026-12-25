"""Render consistent app-owned outline icons and adaptive launcher artwork.

The source logo is the unchanged user-provided logo.png. Only canvas padding is
changed. The Android adaptive foreground safe-zone is the inner 66/108 circle.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops
from math import hypot
ROOT=Path(__file__).resolve().parents[1]
assets=ROOT/'assets'
out=assets/'icons'
out.mkdir(exist_ok=True)
S=5
for name in ('home','order','washer','ready','wallet','clock','chevron','plus','camera','close','search','down','qris','check'):
 im=Image.new('RGBA',(24*S,24*S),(0,0,0,0));d=ImageDraw.Draw(im)
 def xy(t):return tuple(round(v*S) for v in t)
 def line(t,w=1.65):d.line(xy(t),fill='white',width=round(w*S),joint='curve')
 def box(t,r=2,w=1.6):d.rounded_rectangle(xy(t),radius=round(r*S),outline='white',width=round(w*S))
 def circle(x,y,r,w=1.6):d.ellipse(xy((x-r,y-r,x+r,y+r)),outline='white',width=round(w*S))
 if name=='home':
  line((2,11,12,2.5,22,11));box((5,9,19,22),1.8);line((9.5,21,9.5,15,14.5,15,14.5,21))
 elif name=='order':
  box((5,2,19,22),2.5);line((8,7,16,7));line((8,11,16,11));line((8,15,14,15))
 elif name=='washer':
  box((2.5,2,21.5,22),3);line((3,7,21,7));circle(12,14,5);d.ellipse(xy((5.5,3.8,7.5,5.8)),fill='white')
 elif name=='ready':
  box((2.5,6,21.5,22),3);line((7,6,7,2,17,2,17,6));line((7.5,14,10.5,17,16.5,11),1.8)
 elif name=='wallet':
  box((2,5,22,20),3);box((14,10,22,16),2.5);d.ellipse(xy((16.5,12,18.5,14)),fill='white')
 elif name=='clock':
  circle(12,12,9.5);line((12,6,12,12,17,15))
 elif name=='chevron':line((8,5,15,12,8,19),2)
 elif name=='plus':line((3,12,21,12),2.8);line((12,3,12,21),2.8)
 elif name=='camera':
  box((2,6,22,21),3);line((7,6,7,3.5,17,3.5,17,6));circle(12,13.5,4.5)
 elif name=='close':line((5,5,19,19),2);line((19,5,5,19),2)
 elif name=='search':circle(10,10,6.5);line((15,15,21,21),2)
 elif name=='down':line((5,8,12,15,19,8),2)
 elif name=='qris':
  for x,y in ((2,2),(15,2),(2,15)):box((x,y,x+7,y+7),1.3);d.rectangle(xy((x+2.6,y+2.6,x+4.4,y+4.4)),fill='white')
  line((15,16,20,16,20,20,16,20,16,23));line((12,12,14,12))
 elif name=='check':line((4,12,9,17,20,6),2.4)
 im.save(out/(name+'.png'))
logo=Image.open(assets/'logo.png').convert('RGB')
bg=logo.getpixel((0,0))
# Use the non-background artwork bounding circle so all letters stay safely
# inside even a circular launcher mask. Preserve original brand art/colour.
maxr=max(hypot(x-(logo.width-1)/2,y-(logo.height-1)/2)
 for y in range(logo.height) for x in range(logo.width)
 if max(abs(a-b) for a,b in zip(logo.getpixel((x,y)),bg))>22)
size=1024
safe_radius=size*33/108
factor=(safe_radius-16)/maxr
new_size=round(logo.width*factor)
scaled=logo.resize((new_size,new_size),Image.Resampling.LANCZOS)
foreground=Image.new('RGBA',(size,size),(0,0,0,0))
offset=(size-new_size)//2
foreground.paste(scaled,(offset,offset));foreground.save(assets/'launcher-foreground.png')
legacy=Image.new('RGB',(size,size),bg);legacy.paste(scaled,(offset,offset));legacy.save(assets/'launcher-icon.png')
# Check non-bg brand pixels against Android guaranteed safe circle.
assert maxr*factor < safe_radius
print(f'Launcher artwork {new_size}px on 1024px canvas; safe circle radius {safe_radius:.1f}px')
