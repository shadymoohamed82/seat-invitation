#!/usr/bin/env python3
"""Regenerate the bundled wedding-film tracks (see docs/music-licences.md).
Original diatonic progressions + arpeggiation composed for this product,
synthesised with the Python standard library, encoded with ffmpeg."""
import math, struct, wave, subprocess, os
SR=44100
def note_freq(m): return 440*2**((m-69)/12)
def render(chords, bpm, path, style):
    beat=60/bpm; bar=beat*4; total=bar*len(chords)*2
    n=int(total*SR); buf=[0.0]*n
    def add(midi,t0,dur,amp,decay):
        f=note_freq(midi); s=int(t0*SR); e=min(n,int((t0+dur)*SR))
        for i in range(s,e):
            t=(i-s)/SR; env=math.exp(-t*decay)*(1-math.exp(-t*60))
            v=math.sin(2*math.pi*f*t)+0.35*math.sin(4*math.pi*f*t)+0.12*math.sin(6*math.pi*f*t)
            buf[i]+=amp*env*v
    for rep in range(2):
        for ci,ch in enumerate(chords):
            t0=(rep*len(chords)+ci)*bar
            add(ch[0]-12,t0,bar,0.20,0.8)  # bass
            if style=="arp":
                seq=[ch[0],ch[1],ch[2],ch[1]+12,ch[2],ch[1],ch[0]+12,ch[1]]
                for k,m in enumerate(seq): add(m,t0+k*beat/2,beat*1.6,0.16,2.2)
            elif style=="waltz":
                for k in range(3):
                    for m in ch: add(m+(12 if k else 0),t0+k*(bar/3),bar/3*1.4,0.10,1.6)
            else: # pad + sparse melody
                for m in ch: add(m,t0,bar,0.07,0.35)
                add(ch[2]+12,t0+beat,beat*2,0.13,1.4); add(ch[1]+12,t0+beat*3,beat*1.5,0.11,1.6)
    peak=max(abs(x) for x in buf) or 1; gain=0.72/peak
    fade=int(1.2*SR)
    with wave.open(path,'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        frames=b''.join(struct.pack('<h', int(max(-1,min(1,buf[i]*gain*(i/fade if i<fade else ((n-i)/fade if i>n-fade else 1))))*32767)) for i in range(n))
        w.writeframes(frames)
# Original progressions composed for this product (generic diatonic chords, original arpeggiation)
tracks=[
 ("golden-hour", [[60,64,67],[57,60,64],[53,57,60],[55,59,62]], 72, "arp"),
 ("first-dance", [[62,66,69],[59,62,66],[55,59,62],[57,61,64]], 60, "waltz"),
 ("evening-garden",[[57,60,64],[53,57,60],[60,64,67],[55,59,62]], 66, "pad"),
]
out="public/music"
for name,chords,bpm,style in tracks:
    wav=f"/tmp/{name}.wav"; render(chords,bpm,wav,style)
    subprocess.run(["ffmpeg","-y","-v","error","-i",wav,"-codec:a","libmp3lame","-b:a","64k","-ac","1",f"{out}/{name}.mp3"],check=True)
    print(name, os.path.getsize(f"{out}/{name}.mp3"))
