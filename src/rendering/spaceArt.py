"""Offline artist tool for the three original orbital backdrops.

Rebuild with Python 3, NumPy and Pillow (with WebP support).
This is optional: spaceArt.ts is ready to bundle without Python.
"""
import numpy as np
from PIL import Image, ImageFilter
from io import BytesIO
from base64 import b64encode
from pathlib import Path

# Coordinates in normalized viewport width measured from top-left.
W = 2560
H = W*9//16
Y,X=np.mgrid[0:H,0:W].astype('f')
X=(X+.5)/W
Y=(Y+.5)/W
rng = np.random.default_rng(178106)
rand = rng.random((512,512),dtype=np.float32)*2-1
def saturate(x):return np.clip(x,0,1)
def smooth(x):
    t=saturate(x)
    return t*t*(3-2*t)
def mix(a,b,t):return a+(b-a)*t
def rgb(r,g,b):return np.array([r,g,b],'f')
def color(a):return a[...,None]
def noise(x,y):
    x0=np.floor(x)
    y0=np.floor(y)
    u,v=x-x0,y-y0
    u*=u*(3-2*u)
    v*=v*(3-2*v)
    x0=x0.astype(np.int32)&511
    y0=y0.astype(np.int32)&511
    x1,y1=(x0+1)&511,(y0+1)&511
    return mix(mix(rand[y0,x0],rand[y0,x1],u), mix(rand[y1,x0],rand[y1,x1],u), v)

def fbm(x,y,n=6,decay=.55):
    a=1.
    v=0.
    for i in range(n):
        v+=a*noise(x,y)
        x,y=1.63*x-1.25*y+5,1.25*x+1.63*y-2
        a*=decay
    return v
def img(array):
    return Image.fromarray((array+.5).clip(0,255).astype('uint8'))

# Curved planetary limb
C=(.985,.870)
R=.800
DX,DY=X-C[0],Y-C[1]
D=R-np.hypot(DX,DY)
SunX=.612
SunY=C[1]-np.sqrt(R**2-(SunX-C[0])**2)-.004
def sky():
    u,v=X+.03*fbm(3*X,5*Y,5),Y+.05*fbm(4*X,2*Y+47,5)
    t=u+v*.45
    b=v-u*.45+.16
    dust=fbm(4*t,8*b,8,.64)
    veil=fbm(u*9-v*4+17,v*14,7,.70)
    density=np.exp(-np.abs(b*4)**1.8)*np.maximum(.08,1+.6*dust+.22*veil)
    wisps=fbm(14*u+2.5*dust,12*v+4,6,.64)
    corona=np.exp(-np.abs((b+.045)*7))
    out=rgb(4,9,22)+color(density)*rgb(6,14,26)+color(corona*np.maximum(0,wisps+.9))*rgb(9,17,24)
    out+=color(smooth((u-.51)*3)*density*2*smooth(fbm(u*4+35,v*5+7,5)))*rgb(13,8,3)
    out+=color(np.maximum(0,veil+.12))*rgb(1.5,2,3.8)
    out*=color(.8+.2*smooth(veil+dust))
    ridge=np.exp(-np.abs((b+.01*dust+.04)*29))
    out+=color(ridge*np.maximum(0,wisps*.56+veil*.9+.7))*rgb(20,18,12)
    out+=color(smooth((.56-X)*2)*np.maximum(0,veil+.16))*rgb(2,6,11)
    # Fine point stars, in addition to the animated brighter stars.
    si=rng.uniform(0,1,(int(W*8),2))
    sy,sx=(si[:,0]*H).astype('i'), (si[:,1]*W).astype('i')
    halos=np.zeros((H,W),'f')
    a=np.sqrt(np.maximum(.18,density[sy,sx]))
    halos[sy,sx]=(rng.power(.5,len(sy))**2+.04)*a
    glow=img(halos*255).filter(ImageFilter.GaussianBlur(.55*W/1440))
    out+=color((halos+np.asarray(glow)/125)*smooth((X+.01)*2.3))*rgb(80,115,160)
    return out

def globe():
    # Orthographic projection into an equatorial patch.
    nx,ny=DX/R,DY/R
    z=np.sqrt(np.maximum(.0,1-nx*nx-ny*ny))
    sx=.884*nx-.467*ny
    sy=z
    x=sx+.024*fbm(sx*5,sy*5+33,4,.6)
    y=sy+.024*fbm(sx*5,sy*5+3,4,.6)
    terrain=.25+fbm(x*6,y*6,9,.63)
    land=smooth(terrain*14)
    peaks=1-abs(fbm(x*44,y*42+33,5,.67))
    continents=rgb(15,29,41)+color(terrain+peaks)*rgb(14,24,20)
    sea=rgb(4,32,71)+color(fbm(x*8+27,y*6,5))*rgb(1,5,12)
    base=mix(sea,continents,color(land))
    del terrain,continents,sea
    # Animated-looking cyclonic fronts with nested turbulent distortion.
    x=sx.copy()
    y=sy.copy()
    for cx,cy,r,spin in ((.33,.56,.107,-4.),(-.05,.43,.14,3.2),(.11,.76,.14,-1.3),(-.23,.69,.08,-2.5),(.25,.31,.092,-2.4)):
        dx=x-cx;dy=y-cy
        theta=spin*np.exp(-(dx*dx+dy*dy)/(r*r))
        sin,cos=np.sin(theta),np.cos(theta)
        x=cx+dx*cos+dy*sin
        y=cy+dy*cos-dx*sin
    u=fbm(x*6+18,y*7,5,.5)
    v=fbm(x*6,y*7,5,.5)
    x+=u*.075;y+=v*.056
    xy1=fbm(12*x,18*y+61,4,.55)
    xy2=fbm(12*x+13,18*y+67,4,.55)
    x+=xy1*.012;y+=xy2*.011
    cover=fbm(7*x+2,y*14+3,6,.68)
    fluff=fbm(sx*102+xy2,sy*114+xy1,5,.73)
    cloud=cover+.22*fluff+.24*xy1+.18*v-.025
    clouds=saturate((cloud+.145)*1.35)
    haze=saturate((cover+.3)*.9)
    # Shadow, highlights and layered cloud thickness.
    shade=saturate((np.roll(cloud,2,axis=0)+.1)*1.5)
    ridge=saturate(.5+(cloud-np.roll(cloud,1,axis=0))*.7)
    base*=color(1-.55*shade)
    base+=color(haze)*rgb(32,44,70)
    base=mix(base,(rgb(75,105,133)+color(ridge)*rgb(90,85,80)+color(saturate(fluff*.55+.35))*rgb(60,55,55)),color(clouds))
    # Sun over limb, strong dusk terminator and scattered atmosphere.
    daylight=np.exp(-np.maximum(0,sy-.21)**1.52*4.3-(sx+.045)**2*2)
    base*=color(.056+1.12*daylight)
    lights=saturate((fbm(sx*24+13,sy*25+3,5,.7)-.42)*3)*saturate(peaks+1)
    lights*=land*(1-clouds)*smooth((sy-.4)*3)
    lights*=saturate((rng.random(sx.shape,dtype='f')-.84)*9)**3
    halo=np.asarray(img(lights*255).filter(ImageFilter.GaussianBlur(2))).astype('f')/255.
    base+=color(lights+halo*.45)*rgb(255,143,60)
    return base

def compose(planet,stars):
    sx=X-SunX
    sy=Y-SunY
    ds=np.sqrt(sx*sx+sy*sy)
    sun=np.exp(-ds*4)
    out=mix(stars,planet,color(smooth(D*W+.5)))
    # Airglow and high-altitude scattering
    out+=color(np.exp(-np.abs(D)*12)*(.5+sun*.65))*rgb(6,23,66)
    out+=color(np.exp(-np.abs(D)*72)*(.62+sun))*rgb(6,57,132)
    out+=color(np.exp(-np.abs(D)*310)*(.52+sun))*rgb(58,142,168)
    out+=color(np.exp(-np.abs(D)*1220))*rgb(188,226,235)
    out+=color(.028/(ds+.001)*np.exp(-ds*6))*rgb(105,178,255)
    out+=color(.015/(ds+.0002)*np.exp(-ds*21))*rgb(255,250,255)
    out+=color(np.exp(-np.abs(sy)*400)*np.exp(-abs(sx)*14))*rgb(68,96,125)
    out+=color(np.exp(-np.abs(sy)*2150)*np.exp(-abs(sx)*7))*rgb(40,80,100)
    out+=color(.075*np.exp(-ds*7)*np.power(np.sin(np.arctan2(sx,sy)*18+1.)*.5+.5,16))*rgb(102,164,255)
    out*=color(.5+.5*smooth((X-.23)*3.0))
    out*=color(1.-.6*smooth((Y-.37)*6))
    return out

def void(bg):
    # Distant accretion disk. Coordinates align with the ring's projected tilt.
    x0=X-.58
    y0=Y-.254
    x,y=9.7*(x0*.970-y0*.243),9.7*(x0*.243+y0*.970)
    r=np.hypot(x,y)
    theta=np.arctan2(y,x)
    q=fbm(x*.75,y*.9,4)
    out=bg[...,::-1].copy()*rgb(.66,.91,3.13)
    # Light deflected around the black core and gravitational photon ring.
    out*=color(smooth((r-1.08)*3))
    out+=color(smooth((r-.92)*42)*np.exp(-np.abs(r-1.0)*1.15))*rgb(74,19,145)
    out+=color(smooth((r-.92)*42)*np.exp(-np.abs(r-1.0)*15))*rgb(108,46,185)
    out+=color(np.exp(-np.abs(r-.966)*92))*rgb(252,204,216)
    # Lensed back side above and below the core.
    distance=np.abs(y+1.43*np.sqrt(np.maximum(0,1.-x*x*.44)))+np.maximum(0,np.abs(x)-1.45)*.42
    spread=np.maximum(.02,.31+.17*q)
    f=fbm(distance*22+x*.46,theta*1.2,4,.57)*.18+1.
    lensed=np.exp(-distance/spread)*smooth((r-.96)*6)*smooth((.14-y)*3)*f
    out+=color(lensed)*rgb(180,122,246)
    underside=np.exp(-np.abs(y-.95*np.sqrt(np.maximum(0,1.-x*x*.62)))*12.0)
    out+=color(underside*smooth((r-.95)*18)*smooth((1.35-r)*5))*rgb(158,72,184)
    # Foreshortened disk, with fine radial filaments.
    t=np.hypot(x,y*9.0)
    radial=fbm(x*.9+17,t*8,5,.5)
    heat=.82+radial*.42+q*.22
    glow=np.exp(-abs(y)*3.5-abs(x)*.66)
    bright=np.exp(-abs(y)*9-abs(x)*.39)*heat
    out+=color(glow)*rgb(100,55,163)
    out+=color(bright)*rgb(206,201,255)
    out+=color(np.exp(-abs(y)*86-abs(x)*.48)*heat)*rgb(255,220,190)
    return out

def magma(bg):
    # Sunlit embers and cooled basalt on a volcanic world.
    dx=X-.14;dy=Y-.69
    radius=.558
    distance=radius-np.hypot(dx,dy)
    z=np.sqrt(np.maximum(0.,radius**2-dx*dx-dy*dy))
    u=dx*.85+dy*.48
    v=-dx*.12+dy*.32+z*.92
    a=fbm(u*7,v*8,5,.64)
    b=fbm(u*8+58,v*6,5,.67)
    u=u+a*.027
    v=v+b*.027
    moisture=fbm(u*12,v*17,7,.68)
    fissures=np.abs(fbm(u*7+12,v*7,6,.42))
    rock=fbm(u*32+moisture,v*38,7,.71)
    heat=np.exp(-fissures*7.5)*smooth(moisture+rock*.6+.17)
    veins=np.exp(-abs(moisture)*24)*smooth(rock*.8+.14)*.64
    glow=(heat+veins)
    plate=color(glow**1.7)*rgb(360,161,29)+color(saturate(glow*2))*rgb(135,18,1)
    plate+=color(smooth(a+b)*smooth(rock+.2))*rgb(53,20,24)
    plate+=color(np.exp(-z*11))*(rgb(134,48,11)+color(rock+moisture)*rgb(31,20,16))
    out=bg[::-1,::-1,::-1].copy()*rgb(1.8,.95,1.35)
    out=mix(out,plate,color(smooth(distance*W+.5)))
    sun=np.hypot(X-.6,Y-.36)
    out+=color(np.exp(-np.abs(distance)*12))*rgb(96,18,5)
    out+=color(np.exp(-np.abs(distance)*66))*rgb(165,52,9)
    out+=color(np.exp(-np.abs(distance)*310))*rgb(215,117,54)
    out+=color(np.exp(-np.abs(distance)*960))*rgb(255,231,133)
    out+=color(np.exp(-sun*7))*rgb(158,51,25)
    return out

def encode(array, width, quality):
    canvas=img(array)
    if width!=W:
        canvas=canvas.resize((width,width*9//16), Image.Resampling.LANCZOS)
    out=BytesIO()
    canvas.save(out, format="WEBP", quality=quality, method=6)
    return "'data:image/webp;base64,"+b64encode(out.getvalue()).decode()+"'"

if __name__ == "__main__":
    earth=globe()
    stars=sky()
    textures=[
        encode(compose(earth,stars),W,95),
        encode(magma(stars),1600,89),
        encode(void(stars),1600,89),
    ]
    path=Path(__file__).with_name("spaceArt.ts")
    path.write_text(
        "// Generated by spaceArt.py. Base64 WebP images for offline use.\n"
        +"export const backgrounds: string[] = [\n  "
        +",\n  ".join(textures)+"\n];\n",
        encoding="utf-8",
    )

