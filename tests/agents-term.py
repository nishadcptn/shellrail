# term.py LABEL SECONDS 'T:keys;T:keys' -- cmd…  runs in a terminal, prints the text drawn after each mark
import os,pty,sys,time,select,re,signal,struct,fcntl,termios
label,secs,plan=sys.argv[1],float(sys.argv[2]),[(float(a.split(':',1)[0]),a.split(':',1)[1]) for a in sys.argv[3].split(';') if a]; cmd=sys.argv[5:]
pid,fd=pty.fork()
if pid==0: os.execvp(cmd[0],cmd)
fcntl.ioctl(fd,termios.TIOCSWINSZ,struct.pack('HHHH',40,110,0,0)); t0=time.time(); buf=b''; marks=[]
while time.time()-t0<secs:
    while plan and time.time()-t0>=plan[0][0]:
        t,k=plan.pop(0); marks.append((t,k,len(buf))); 
        if k!='-': os.write(fd,k.encode().decode('unicode_escape').encode())
    if select.select([fd],[],[],.05)[0]:
        try: d=os.read(fd,65536)
        except OSError: break
        buf+=d
        if b'\x1b[6n' in d: os.write(fd,b'\x1b[1;1R')
        if b'\x1b[c' in d: os.write(fd,b'\x1b[?62c')
os.kill(pid,signal.SIGTERM); time.sleep(.3)
try: os.kill(pid,signal.SIGKILL)
except OSError: pass
def clean(b): t=b.decode('utf8','ignore'); t=re.sub(r'\x1b\][^\x07\x1b]*(\x07|\x1b\\)','',t); t=re.sub(r'\x1b\[(\d+)?C',' ',t); t=re.sub(r'\x1b\[[0-9;]*H','\n',t); t=re.sub(r'\x1b[\[(][0-9;?<>=]*[a-zA-Z]|\x1b[=>78]','',t); return re.sub(r'[ \r\n]*\n[ \r\n]*','\n',t)
ends=[m[2] for m in marks]+[len(buf)]; print(f'##### {label} start:',clean(buf[:ends[0]])[-900:])
for i,(t,k,p) in enumerate(marks): print(f'##### {label} after {t}s [{k!r}]:',clean(buf[p:ends[i+1]])[-1500:])
