# Voz Voicebox «Narrador Klima» en UNA toma corrida: python voicebox.py <texto.txt> <salida.wav>  (atempo 1.08, 48 kHz)
import json,sys,time,urllib.request as u,subprocess
VB='http://127.0.0.1:17493'; txt=open(sys.argv[1]).read().strip(); out=sys.argv[2]
ps=json.load(u.urlopen(VB+'/profiles')); p=[x for x in ps if x['name']=='Narrador Klima'][0]
req=u.Request(VB+'/generate',data=json.dumps({'profile_id':p['id'],'text':txt,'language':'es','engine':'qwen_voice_design','model_size':'1.7B','seed':7}).encode(),headers={'content-type':'application/json'})
r=json.load(u.urlopen(req)); print('id',r['id'],flush=True)
while True:
    time.sleep(15); s=u.urlopen(VB+f"/generate/{r['id']}/status").read().decode()
    if '"completed"' in s: break
    if any(k in s for k in ('"failed"','"error"','"cancelled"')): sys.exit('fallo '+s[:300])
open(out+'.bruto.wav','wb').write(u.urlopen(VB+f"/audio/{r['id']}").read())
subprocess.run(['ffmpeg','-v','error','-y','-i',out+'.bruto.wav','-af','atempo=1.08','-ar','48000',out],check=True); print('ok',out)
