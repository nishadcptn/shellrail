# Pretend AI server: first asks to run a command, then says done.
import json,sys
from http.server import *
CMD='touch made-by-agent && echo hello'
class H(BaseHTTPRequestHandler):
    def log_message(s,*a): pass
    def do_GET(s): s.send_response(200); s.send_header('content-type','application/json'); s.end_headers(); s.wfile.write(b'{"data":[],"models":[]}')
    do_HEAD=do_GET
    def do_POST(s):
        b=s.rfile.read(int(s.headers.get('content-length',0))); pass
        try: j=json.loads(b)
        except Exception: j={}
        ev=[]
        if 'count_tokens' in s.path: return s.js({'input_tokens':5})
        if s.path.startswith('/v1/messages'):
            tools=[t.get('name') for t in j.get('tools',[])]; done='tool_result' in json.dumps(j.get('messages',[])[-1:]); use='Bash' in tools and not done
            ev.append(('message_start',{'type':'message_start','message':{'id':'m1','type':'message','role':'assistant','model':j.get('model','x'),'content':[],'stop_reason':None,'stop_sequence':None,'usage':{'input_tokens':5,'output_tokens':1}}}))
            if use:
                ev+= [('content_block_start',{'type':'content_block_start','index':0,'content_block':{'type':'tool_use','id':'toolu_1','name':'Bash','input':{}}}),('content_block_delta',{'type':'content_block_delta','index':0,'delta':{'type':'input_json_delta','partial_json':json.dumps({'command':CMD,'description':'Make a file'})}})]
            else: ev+= [('content_block_start',{'type':'content_block_start','index':0,'content_block':{'type':'text','text':''}}),('content_block_delta',{'type':'content_block_delta','index':0,'delta':{'type':'text_delta','text':'ALLDONE'}})]
            ev+= [('content_block_stop',{'type':'content_block_stop','index':0}),('message_delta',{'type':'message_delta','delta':{'stop_reason':'tool_use' if use else 'end_turn','stop_sequence':None},'usage':{'output_tokens':9}}),('message_stop',{'type':'message_stop'})]
            if not j.get('stream'): return s.js({'id':'m1','type':'message','role':'assistant','model':'x','content':[{'type':'text','text':'ok'}],'stop_reason':'end_turn','usage':{'input_tokens':1,'output_tokens':1}})
        elif 'responses' in s.path:
            names=[t.get('name') or t.get('type') for t in j.get('tools',[])]; done='call_output' in json.dumps(j.get('input',[]))
            if done: it={'type':'message','role':'assistant','id':'msg1','content':[{'type':'output_text','text':'ALLDONE'}]}
            else:
                n='exec_command' if 'exec_command' in names else 'shell_command' if 'shell_command' in names else 'shell'; a={'cmd':CMD} if n=='exec_command' else {'command':CMD if n=='shell_command' else ['bash','-lc',CMD]}; a.update(sandbox_permissions='require_escalated',justification='Need to make a file')
                it={'type':'function_call','id':'fc1','call_id':'c1','name':n,'arguments':json.dumps(a)}
            ev=[('response.created',{'type':'response.created','response':{'id':'r1'}}),('response.output_item.done',{'type':'response.output_item.done','output_index':0,'item':it}),('response.completed',{'type':'response.completed','response':{'id':'r1','usage':{'input_tokens':1,'output_tokens':1,'total_tokens':2,'input_tokens_details':None,'output_tokens_details':None}}})]
        else: return s.js({})
        s.send_response(200); s.send_header('content-type','text/event-stream'); s.end_headers()
        for n,d in ev: s.wfile.write(f'event: {n}\ndata: {json.dumps(d)}\n\n'.encode())
    def js(s,o): s.send_response(200); s.send_header('content-type','application/json'); s.end_headers(); s.wfile.write(json.dumps(o).encode())
ThreadingHTTPServer(('127.0.0.1',int(sys.argv[1])),H).serve_forever()
