"""Moonlight Courier. An original pixel animation for LoopMint.
Run with Python 3.8+, Pillow, and ffmpeg (VP9 encoder) on PATH.
python scene.py [path-to-ffmpeg]
No audio, fonts, downloaded art or network access.
"""
import sys, subprocess, random, shutil, tempfile
from pathlib import Path
from math import cos, sin, tau
from PIL import Image, ImageDraw

W, H, N = 320, 180, 96
ink='#231933'
slate='#493552'
steel='#766281'
cream='#fff7d7'
white='#fffef1'
honey='#ffc478'
apricot='#ef9454'
sand='#ffde9c'
shadow='#c67958'
red='#ef3435'
cherry='#ae2437'
rose='#ff704e'
dark='#191932'
blue='#293058'
road='#464972'

def box(x,y,a,b,c): d.rectangle((x,y,a,b),fill=c)
def dot(x,y,c): d.point((x,y),fill=c)
def poly(c,*p): d.polygon(p,fill=c)
def line(c,*p,w=1): d.line(p,fill=c,width=w)
def oval(x,y,a,b,c): d.ellipse((x,y,a,b),fill=c)
def disc(x,y,r,c): oval(x-r,y-r,x+r,y+r,c)
def star(x,y,r,c):
    box(x-r,y,x+r,y,c); box(x,y-r,x,y+r,c)
    if r>1: box(x-1,y-1,x+1,y+1,c)
def stripe(y,a,c): box(0,y,W,a,c)

def wave(cycles=1,off=0): return sin(tau*(t*cycles+off))
def fade(x,y,r,col,alpha):
    # Integer rings for soft pixel lights, no subpixel interpolation.
    for r2 in [r,3*r//4,r//2]:
        disc(x,y,r2,(*col,alpha))

def sky():
    rng=random.Random(82)
    for stop,col in [(0,'#272568'),(6,'#332e79'),(14,'#41358a'),
                     (23,'#514099'),(31,'#684ba5'),(38,'#8856aa'),
                     (43,'#a760ac'),(48,'#ca6da2'),(54,'#ef80a0'),
                     (58,'#ff9a8b'),(63,'#ffb37e'),(68,'#ffd184')]:
        stripe(stop,100,col)
    for j in range(67):
        x,y=rng.randrange(W),rng.randrange(42)
        phase=wave(rng.choice([1,2,3]),rng.random())
        if phase>-.75: dot(x,y,cream if phase>.5 else '#bc9ccf')
    for j,(x,y) in enumerate([(13,16),(60,32),(78,11),(110,21),(197,8),(216,35),(287,23),(305,6)]):
        v=wave(2,.64*j)
        star(x,y,2 if v>.6 else 1 if v>-.68 else 0,'#fffada')
    # Falling star
    if 6<=frame<34:
        p=(frame-6)
        for j in range(min(19,p*2,2*(34-frame))):
            x,y=(123-p*3+j,5+p-j//3)
            dot(x,y,'#ffdfac' if j<6 else '#c8accc')
        star(123-p*3,5+p,1,white)
    fade(246,31,33,(255,199,140),17)
    disc(246,31,16,'#ffc383')
    disc(246,30,15,'#ffe49c')
    disc(245,29,14,'#fff7c4')
    for a,b,r in [(236,32,1),(239,37,2),(250,21,1),(255,25,2),(243,40,1)]: disc(a,b,r,'#ffe9ab')
    # Horizontal cloud banks wrap by their own tile width.
    def cloud(x,y,length,height):
        for i,j in [(-1,'#ffaf97'),(0,'#f4819e'),(2,'#b860a0')]:
            poly(j,(x,y+i),(x+length//5,y-1+i),(x+length//3,y-height//2+i),
                 (x+length//2,y-height//3+i),(x+3*length//5,y-height+i),
                 (x+7*length//10,y-height+i),(x+4*length//5,y-height//4+i),
                 (x+9*length//10,y-height//4+i),(x+length,y+i))
        line('#ffa593',(x-5,y+1),(x+length//3,y+1))
        line('#fb98a1',(x+length+4,y),(x+length+9,y))
    for off in range(-2,6):
        x=off*96-round(t*96)
        cloud(x+18,51,46,7)
    for off in range(-2,7):
        x=off*64-round(t*64)
        cloud(x+37,59,28,4)
    cloud(1,33,24,3)
    cloud(275,41,61,4)
    for off in range(-2,7):
        x=off*64-round(t*64)
        line('#ffc7a6',(x+6,54),(x+19,54))
        line('#d779af',(x+31,39),(x+46,39))
        line('#d779af',(x+44,38),(x+54,38))
    # Distant, stationary ridgeline.
    rng=random.Random(293)
    for x in range(W):
        y=round(70+8*sin(x*.043)+3*sin(x*.12)+1.3*sin(x*.3)+1.5*rng.random())
        box(x,y,x,96,'#9064a0')
        if sin(x*.09)>.5: box(x,y,x,y+1,'#c379a6')
        y=round(79+5*sin(x*.08)+4*sin(x*.034+1)+.9*sin(x*.17)+rng.random()*1.6)
        box(x,y,x,96,'#565598')
    for i in range(145):
        x=rng.randrange(W)
        y=rng.randrange(84,93)
        line(rng.choice([sand,rose,'#ee8c91']),(x,y),(x+rng.randrange(3),y))
    stripe(93,133,'#7562a4'); stripe(98,127,'#6055a1'); stripe(108,128,'#414888')
    for j in range(75):
        x=rng.randrange(W)
        y=rng.randrange(93,122)
        c=rng.choice(['#8782cf','#353971','#aea0d3','#ea88a2'])
        x+=round(2*wave(2,.13*j))
        line(c,(x,y),(x+rng.randrange(3,16),y))
    for i in range(26):
        y=93+i
        x=246+round(6*wave(2,i*.17))
        if i%4!=3:
            w=rng.randrange(3,16)
            box(x-w,y,x+w,y,rng.choice(['#efa2a1','#ffbe89','#ffdc9b']))
        a,b=x+rng.choice([-1,1])*rng.randrange(10,20),rng.randrange(1,6)
        box(a,y,a+b,y,'#ffb896')

def pine(x,y,h,c):
    box(x-1,y-h+3,x+1,y,c)
    for k in range(4):
        w=(k+2)*h//28
        a=y-h+round(k*h*.17)
        b=a+round(h*.33)
        poly(c,(x,a),(x-w,b),(x-w//2,b-1),(x,b-2),(x+w,b),(x+1,a+5))
        line(c,(x-1,b-2),(x+w+1,b))

def house(x,y,w,h,tint):
    a=y-h
    box(x,a,x+w,y,dark)
    box(x+2,a+2,x+w-2,y-1,'#413960')
    box(x+2,a+1,x+5,y-2,'#715077')
    box(x+w-7,a-8,x+w-5,a,dark)
    top=a-w//3
    poly(dark,(x-3,a+1),(x+w//2,top),(x+w+3,a+1))
    line('#ffac78',(x-3,a),(x+w//2,top-1),(x+w+1,a-1))
    for j in range(x+3,x+w-3,6):
        box(j,a+3,j+3,a+8,ink)
        box(j+1,a+4,j+2,a+7,tint); box(j+1,a+4,j+2,a+5,honey)
    dot(x+w//2,a-2,sand)

def shore():
    for i in range(-1,3):
        x=i*320-round(t*320)
        # Island silhouettes slide between road and lake.
        for j in (20,43,69,91,104,125,197,301,313):
            pine(x+j,118,(j*5)%24+18,'#37376a')
        house(x-4,120,22,21,rose)
        house(x+37,120,18,15,'#f68954')
        house(x+59,120,27,23,'#ff8b50')
        house(x+274,120,18,18,rose)
        house(x+293,120,22,13,'#ff8b50')
        for j,h in [(9,45),(22,66),(31,41),(49,28),(90,39),(115,29),(170,40),(211,24),(269,31),(308,51)]:
            pine(x+j,123,h,'#20284b')
        for j in range(11):
            a=x+j*30
            oval(a,115+j%4,a+36,127,'#25274a')
    # Harbor railing
    stripe(120,127,'#242444')
    stripe(114,116,dark)
    stripe(114,114,'#d47486')
    for x in range(-30,350,24):
        a=x-4*(frame%6)
        box(a,114,a+2,126,dark)
        box(a,114,a,120,'#75466d')
    for i in range(-1,5):
        x=i*192+32-round(t*384)
        box(x-2,82,x+2,128,dark)
        box(x-1,84,x-1,120,'#84547b')
        box(x-4,119,x+4,128,dark)
        box(x-4,83,x+4,86,dark)
        fade(x,76,21,(255,163,79),33)
        poly(dark,(x-7,70),(x+7,70),(x+4,84),(x-4,84))
        poly('#ff9e45',(x-5,72),(x+5,72),(x+3,82),(x-3,82))
        poly('#ffec95',(x-4,73),(x+4,73),(x+2,81),(x-2,81))
        box(x-1,74,x+1,80,white)
        poly(dark,(x-9,71),(x,63),(x+9,71))
        line('#db8390',(x-9,70),(x,63),(x+7,69))
        box(x-1,62,x+1,64,dark)
        dot(x,61,sand)

def street():
    stripe(125,179,road)
    stripe(124,126,'#98618b');stripe(124,124,'#ffad88')
    stripe(127,131,'#272849');stripe(132,133,'#353660')
    for x in range(0,350,32):
        x=x-4*(frame%8)
        box(x,125,x+1,131,'#292543')
        box(x+2,126,x+13,127,'#6b496a')
        box(x+4,134,x+20,134,'#67608f')
        box(x+8,141,x+13,141,'#393660')
        box(x+22,153,x+26,153,'#36365c')
    for x in range(-64,391,64):
        a=x-4*(frame%16)
        poly('#efae90',(a,164),(a+33,164),(a+30,167),(a-3,167))
        line('#fcdcaa',(a,164),(a+31,164))
        line('#70608c',(a-12,157),(a+2,157))
    stripe(171,172,'#a0749a');stripe(173,179,dark)
    for x in range(-12,450,96):
        x=x-8*(frame%12)
        for a,b in [(x,167),(x+9,171),(x+36,169),(x+64,166)]:
            poly(dark,(a,175),(a+4,b+2),(a+4,174),(a+12,b),(a+8,174),(a+17,b+4),(a+16,175))
            line('#614879',(a+12,b+4),(a+6,177),(a+15,174))
        for a,b in [(x+15,173),(x+19,171),(x+72,176)]:
            box(a,b,a+1,b+1,'#f58069')
            dot(a+1,b,'#faaf6e')
            dot(a-2,b+2,'#a27992')
    # Dusk glints and motion streaks on the pavement.
    for i in range(6):
        a=round(320*((i/6-2*t)%1))
        b=round(128+5*wave(2,i*.61))
        if wave(3,i*.27)>.12: star(a,b,1 if wave(3,i*.27)>.8 else 0,'#ffe6a3')
    for i in range(3):
        phase=(5*t+i*.34)%1
        a,b=round(91-42*phase),round(151+i*4-6*phase)
        size=round(sin(phase*tau/2)*10)
        if size>1: line('#ce8c92' if i!=1 else '#f9b181',(a-size,b),(a,b))


def wheel(x):
    y=143
    disc(x,y,16,ink)
    disc(x,y,14,'#342e47')
    d.arc((x-14,y-14,x+14,y+14),155,315,steel)
    d.arc((x-14,y-14,x+14,y+14),15,104,'#534665')
    disc(x,y,11,ink)
    disc(x,y,10,'#bb96a0')
    disc(x,y,9,'#ffdbad')
    disc(x,y,8,steel)
    disc(x,y,7,slate)
    for i in range(5):
        r=tau*(4*t+i/5)
        a,b=x+round(8*cos(r)),y+round(8*sin(r))
        line('#ffdfb6',(x,y),(a,b),w=2)
        dot(a,b,white)
    disc(x,y,4,ink)
    disc(x,y,3,'#ba7167')
    disc(x,y,2,'#ffcd89')
    dot(x-1,y-1,white)

def scooter():
    # Wheels and moving shadow
    oval(84,155,213,161,'#35315a')
    oval(92,156,204,160,ink)
    wheel(113);wheel(190)
    # Kickstand, drive housing, exhaust
    poly(ink,(95,140),(140,139),(145,149),(107,147),(95,144))
    poly(steel,(101,141),(137,141),(141,146),(109,145))
    oval(106,137,120,149,ink)
    oval(108,139,118,147,steel)
    oval(110,140,116,145,slate)
    box(89,144,113,151,ink);box(87,145,91,150,ink)
    box(89,145,110,148,steel);box(91,145,109,146,cream)
    box(89,146,90,148,slate);box(100,145,103,145,white)
    # Front fork
    line(ink,(177,111),(190,144),w=8)
    line(steel,(177,111),(190,144),w=4)
    line(cream,(179,111),(191,143))
    disc(190,143,4,ink);disc(190,143,2,honey)
    # Front fender
    poly(ink,(169,141),(173,133),(180,127),(185,125),(195,125),
         (202,128),(208,134),(209,137),(199,137),(195,135),(186,135),
         (178,139),(176,142))
    poly(cherry,(172,139),(175,133),(184,127),(194,126),(203,131),(206,135),
         (198,135),(196,133),(185,133),(176,139))
    poly(red,(174,136),(177,131),(185,127),(194,127),(200,129),(204,134),
         (197,133),(188,131),(180,133))
    line(honey,(177,132),(185,128),(195,128),(200,130))
    line(white,(190,128),(195,128))
    # Step and front shield
    poly(ink,(120,131),(169,131),(168,102),(180,102),(187,110),(188,119),
         (184,126),(179,133),(172,141),(133,141))
    poly(cherry,(130,133),(172,133),(171,104),(178,104),(185,111),(186,119),
         (182,126),(171,139),(135,139))
    poly(red,(139,134),(174,134),(174,106),(179,106),(183,111),(183,120),(177,130),
         (170,137),(139,137))
    poly(rose,(176,107),(181,109),(185,117),(184,121),(177,131),(180,122))
    line(sand,(181,110),(184,114),(184,120),(181,124))
    box(143,131,170,133,ink);box(148,132,169,132,steel)
    # Rear rounded fairing

    poly(ink,(90,133),(93,125),(99,118),(107,114),(138,113),(146,117),
         (151,125),(151,134),(147,140),(143,142),(126,142),(119,138),
         (111,136),(90,136))
    poly(cherry,(92,133),(95,125),(100,120),(108,116),(137,115),(144,118),
         (149,125),(149,133),(146,138),(142,140),(127,140),(119,136),
         (109,134),(92,134))
    poly(red,(93,133),(97,125),(103,120),(113,116),(134,116),(145,120),(148,126),
         (148,132),(143,136),(129,136),(122,133),(110,131))
    poly(rose,(95,129),(102,122),(114,117),(135,117),(142,119),(145,122),
         (114,122),(103,125))
    line(sand,(96,130),(102,124),(110,121),(135,121))
    line(white,(106,122),(113,120),(123,120))
    line('#ffe18e',(98,133),(105,132),(116,132),(126,136),(142,136))
    for x in [127,132,137]:
        line(cherry,(x,131),(x+2,126),w=2)
        line(ink,(x,130),(x+2,126))
        dot(x,132,sand)
    # Tail lights, parcel rack, saddle
    box(89,120,96,129,ink)
    box(90,122,94,127,cherry); box(90,122,92,125,rose)
    box(90,122,92,123,sand)
    box(85,116,124,120,ink);box(87,117,118,118,steel)
    poly(ink,(116,111),(120,108),(152,109),(155,112),(154,117),(150,119),(119,119),(116,117))
    box(118,112,152,116,'#523046')
    box(120,111,150,114,'#905157')
    line('#ffaf77',(121,111),(150,111))
    # Headlamp and handlebar
    poly(ink,(171,105),(171,99),(178,95),(187,95),(193,99),(192,106),(187,109),(178,109))
    poly(cherry,(173,104),(173,100),(178,97),(188,97),(190,104),(187,107),(177,107))
    poly(red,(173,103),(173,100),(178,97),(187,97),(187,104))
    line(rose,(174,100),(179,97),(186,97)); line(cream,(180,97),(184,97))
    oval(183,95,193,109,ink);oval(185,96,192,107,apricot)
    oval(186,97,192,106,'#fff08d');oval(188,98,192,104,white)
    poly((255,217,126,28),(193,99),(274,82),(291,129),(193,105))
    poly((255,239,151,27),(193,100),(244,96),(251,114),(193,104))
    fade(191,102,12,(255,212,83),45)
    box(162,100,178,105,ink); box(166,101,176,102,steel)
    # Wing mirror
    line(ink,(176,99),(177,91),(181,88),w=3)
    line(cream,(177,97),(178,91),(182,88))
    oval(178,82,188,91,ink)
    oval(180,83,186,89,steel)
    oval(181,83,186,87,'#aee5df')
    line(white,(182,86),(184,84))

def parcel():
    # Kraft-paper box closed with two bands and a heart seal.
    box(88,93,120,117,ink)
    box(90,95,118,115,shadow)
    box(90,96,114,113,apricot)
    box(91,96,113,112,honey)
    box(87,92,121,100,ink)
    box(89,94,119,98,apricot)
    box(89,94,114,98,honey)
    box(89,94,114,95,sand)
    box(94,94,97,115,cherry);box(94,94,96,112,red)
    box(94,94,96,95,rose)
    box(109,94,112,115,cherry);box(109,94,111,112,red)
    box(109,94,111,95,rose)
    box(94,100,112,112,shadow)
    box(95,100,111,111,cream)
    line(apricot,(95,101),(103,106),(111,101))
    line(apricot,(95,110),(101,105))
    line(apricot,(111,110),(105,105))
    poly(red,(100,105),(101,104),(103,105),(105,104),(106,105),(106,106),
         (103,109),(100,106))

def body():
    # Golden striped tail upwards, behind the cargo
    k=round(3*wave(2))
    m=round(2*wave(2,.25))
    for w,c in [(12,ink),(8,apricot),(5,honey)]:
        path=[(130,107),(104,113),(91,112),(82,110+k),(77,104+k),(76+m,98+k)]
        line(c,*path,w=w)
        for x,y in path: disc(x,y,w//2,c)
    disc(76+m,98+k,4,cream)
    line(shadow,(79,104+k),(73,105+k),w=2)
    line(shadow,(84,107+k),(80,113+k),w=2)
    parcel()
    # Cream jacket, mail strap and leg on footrest
    poly(ink,(132,86),(154,86),(160,97),(159,109),(153,114),(126,114),(123,108),(127,95))
    poly(apricot,(133,88),(152,88),(158,97),(157,109),(152,112),(127,112),(125,108),(129,95))
    poly(cream,(135,91),(152,89),(157,97),(156,109),(151,110),(130,110),(130,100))
    line(shadow,(130,109),(151,91),w=6)
    line('#704152',(130,109),(151,91),w=3)
    line(honey,(138,103),(141,101),w=2)
    poly(ink,(137,106),(141,103),(157,103),(162,107),(163,121),(167,124),(167,129),
         (164,131),(153,131),(149,126),(149,115),(138,114))
    poly(honey,(138,108),(143,105),(156,105),(160,108),(161,122),(165,125),(165,128),
         (163,129),(154,129),(151,126),(151,113),(139,112))
    poly(cream,(139,108),(143,105),(156,105),(160,108),(161,122),(165,125),(165,128),
         (156,128),(154,126),(153,110),(139,110))
    line(honey,(151,114),(157,115),(151,116))
    line(honey,(152,118),(156,119),(152,120))
    line(shadow,(152,114),(154,115));line(shadow,(152,118),(153,119))
    box(159,126,159,128,shadow);box(163,126,163,128,shadow)
    # Near forepaw reaching to handle
    for w,c in [(13,ink),(9,honey),(6,cream)]:
        line(c,(148,96),(154,101),(165,102),w=w)
        for x,y in [(148,96),(154,101),(165,102)]:
            disc(x,y,w//2,c)
    oval(161,96,171,107,ink); oval(162,98,169,105,cream)
    line(shadow,(166,103),(166,105))

def scarf():
    # Wind ripples propagate from collar to the loose end.
    for j in (1,0):
        points=[]
        for x in range(70 if j==0 else 81,136):
            a=(136-x)/75
            y=86 + 4*j - a*(16 if j==0 else 10) + a*5*wave(4,x/42+j/4)
            points.append((x,round(y)))
        for offset,c in [(5,ink),(3,cherry),(2,red),(1,rose)]:
            p=[(x,y-(2 if c==rose else 0)-max(0,6-(x-points[0][0]))//2) for x,y in points]
            q=[(x,y+offset) for x,y in p]+[(x,y-offset) for x,y in reversed(p)]
            poly(c,*q)
        x,y=points[0]
        line(ink,(x,y-8),(x+1,y+2),w=2)
        for x,y in points[8:11]+points[14:16]:
            box(x,y-3,x,y+3,'#ffba65')
    oval(120,77,162,95,ink)
    oval(122,79,160,93,cherry)
    oval(123,81,160,91,red)
    line(rose,(125,87),(133,91),(152,90),(158,88),w=2)
    oval(119,83,131,95,ink);oval(121,85,129,93,cherry)
    oval(122,85,129,91,red);box(123,86,126,87,rose)

def kitty():
    # Outer silhouette and rounded cheeks
    poly(ink,(116,66),(118,60),(118,40),(120,37),(124,37),
         (137,46),(145,45),(155,46),(168,37),(172,37),(174,39),
         (175,62),(177,67),(177,74),(174,80),(169,85),(161,88),(150,90),
         (136,89),(125,86),(119,81),(115,74),(115,69))
    poly(honey,(118,67),(120,61),(120,41),(121,39),(124,39),
         (137,48),(145,47),(155,48),(168,39),(171,39),(172,41),
         (173,62),(175,67),(175,74),(172,79),(168,83),(161,86),(150,88),
         (136,87),(126,84),(121,80),(117,74),(117,69))
    poly(cream,(121,66),(124,62),(122,43),(137,50),(145,48),(155,49),(170,41),
         (172,62),(175,67),(175,74),(172,79),(168,83),(161,85),(150,86),
         (136,85),(128,82),(123,78),(120,74))
    # Ginger ear tips and patches
    poly(apricot,(120,68),(120,41),(121,39),(124,39),(137,48),(133,56),(126,63))
    poly(honey,(121,59),(121,41),(123,40),(134,48),(130,54))
    poly(shadow,(123,57),(123,43),(131,50))
    poly('#ff9180',(124,56),(124,45),(130,50))
    poly(honey,(155,48),(168,39),(171,39),(172,41),(173,60),(166,55))
    poly(shadow,(161,50),(169,43),(170,56))
    poly('#ff9486',(163,50),(168,45),(169,55))
    poly(honey,(136,49),(144,47),(156,48),(153,55),(151,55),(150,51),
         (147,51),(146,56),(144,56),(142,51),(140,55),(138,55))
    line(white,(133,51),(141,48),(153,48),(159,51))
    line(white,(157,48),(168,40),(171,40))
    line(white,(172,47),(172,59),(175,68))
    # Cheek stripes
    poly(apricot,(118,66),(127,66),(120,69),(118,69))
    poly(apricot,(117,72),(125,71),(120,75),(118,75))
    # Blinking eyes
    for x in (139,164):
        if frame in (29,30,31,32):
            line(ink,(x-3,68),(x-1,66),(x+1,66),(x+3,68),w=2)
        else:
            oval(x-3,61,x+3,70,ink)
            box(x-2,62,x+2,69,ink)
            box(x-1,68,x+1,69,'#a36355')
            box(x-2,63,x,65,white)
            dot(x+1,67,white)
    # Little mouth and blush
    line(ink,(146,73),(147,75),(150,75),(152,73),(154,75),(157,75),(158,73),w=1)
    box(151,71,153,72,ink);box(150,70,154,71,ink)
    box(151,70,153,70,'#b5615d')
    oval(128,71,137,75,'#ffb194');oval(165,71,172,75,'#ffb194')
    for x in (130,133,136,167,170): line('#ef7f74',(x,72),(x-1,74))
    line(ink,(127,72),(112,70),w=1);line(ink,(126,76),(113,78),w=1)
    line(ink,(171,71),(182,68)); line(ink,(171,75),(182,77))
    # Tiny golden dispatch badge above the left eye
    star(131,57,3,'#bc6541');star(131,56,2,'#ffba48')
    dot(131,55,white)

def render(n):
    global d,t,frame
    frame=n; t=n/N
    img=Image.new('RGB',(W,H))
    d=ImageDraw.Draw(img,'RGBA')
    sky(); shore(); street()
    # Reserve a 1:1 safe area for the courier.
    rider=img.crop((7,0,W,H))
    d=ImageDraw.Draw(rider,'RGBA')
    scooter(); body(); scarf()
    img.paste(rider,(7,0))
    layer=Image.new('RGBA',(W,H))
    d=ImageDraw.Draw(layer)
    kitty()
    img.paste(layer,(7+round(wave(2,.3)),round(wave(4))),layer)
    return img.resize((640,360),Image.NEAREST)

def main():
    path=Path(__file__).resolve().parent
    render(0).save(path/'scene.png')
    if '--still' in sys.argv: return
    ffmpeg=sys.argv[1] if len(sys.argv)>1 else shutil.which('ffmpeg')
    if not ffmpeg: raise SystemExit('Please install ffmpeg or supply its path as an argument.')
    with tempfile.TemporaryDirectory() as temp:
        encode(path,ffmpeg,Path(temp)/'courier.webm')
    print((path/'scene.webm').stat().st_size,'bytes')

def encode(path,ffmpeg,intermediate):
    args=[ffmpeg,'-hide_banner','-loglevel','warning','-y','-f','rawvideo',
          '-pix_fmt','rgb24','-s','640x360','-framerate','24','-i','pipe:0',
          '-an','-c:v','libvpx-vp9','-threads','4','-row-mt','1',
          '-b:v','0','-crf','30','-speed','2','-pix_fmt','yuv420p',
          '-g','48','-map_metadata','-1',str(intermediate)]
    with subprocess.Popen(args,stdin=subprocess.PIPE) as ff:
        for n in range(N):
            ff.stdin.write(render(n).tobytes())
        ff.stdin.close()
        if ff.wait(): raise SystemExit('Encoding failed')
    # WebM stores milliseconds. Round starts down so that seeking to n/24 s
    # selects frame n, then preserve each following boundary and the 4 s end.
    stamp='trunc(N*1000/24)'
    rule=f'setts=pts={stamp}:dts={stamp}:duration=trunc((N+1)*1000/24)-{stamp}'
    subprocess.run([ffmpeg,'-hide_banner','-loglevel','warning','-y','-i',str(intermediate),
                    '-map_metadata','-1','-c:v','copy','-bsf:v',rule,str(path/'scene.webm')],check=True)

if __name__=='__main__':
    main()
