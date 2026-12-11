"""Original aperture/scan mark, drawn locally without cloud services."""
from pathlib import Path
import subprocess
from PIL import Image, ImageDraw
root=Path(__file__).resolve().parents[1]
folder=root/'build/FluxStudio.iconset';folder.mkdir(parents=True,exist_ok=True)
for size in (16,32,128,256,512):
    for scale in (1,2):
        n=size*scale
        im=Image.new('RGBA',(n,n));d=ImageDraw.Draw(im)
        d.rounded_rectangle((n*.035,n*.035,n*.965,n*.965),radius=n*.22,fill='#303036')
        for x,y,dx,dy in ((.25,.25,1,1),(.75,.25,-1,1),(.25,.75,1,-1),(.75,.75,-1,-1)):
            d.line([(n*x,n*(y+dy*.14)),(n*x,n*y),(n*(x+dx*.14),n*y)],fill='#E0E2F8',width=max(1,int(n*.045)))
        d.ellipse((n*.43,n*.43,n*.57,n*.57),fill='#999FE7')
        im.save(folder/f'icon_{size}x{size}{"@2x" if scale==2 else ""}.png')
im.save(root/'desktop/FluxStudio.icns', format='ICNS')
