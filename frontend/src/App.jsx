import React,{useEffect,useRef,useState} from 'react';
import {Bot,FileText,UploadCloud,Send,Trash2,Sparkles,LoaderCircle} from 'lucide-react';
import './markdown.css';
// Use same-origin API paths by default. Vite proxies these during development;
// deployed frontends can set VITE_API_URL to their backend origin.
const API=(import.meta.env.VITE_API_URL||'').replace(/\/$/, '');
function connectionError(error){
 return error instanceof TypeError
  ? `Cannot reach the DocuMind API${API?` at ${API}`:''}. Check that the backend is running and VITE_API_URL is correct.`
  : error.message;
}
async function apiResponse(response){
 const body=await response.text();
 let data;
 try{data=body?JSON.parse(body):{}}catch{data={detail:body||response.statusText}}
 if(!response.ok)throw Error(data.detail||data.message||`Request failed (${response.status})`);
 return data;
}
function decodeEntities(text){
 const named={nbsp:' ',amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
 return text.replace(/\\([*_`])/g,'$1').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(entity,code)=>{
  if(code[0]==='#'){
   const number=code[1].toLowerCase()==='x'?parseInt(code.slice(2),16):parseInt(code.slice(1),10);
   return Number.isInteger(number)&&number>=0&&number<=0x10ffff&&!(number>=0xd800&&number<=0xdfff)?String.fromCodePoint(number):entity;
  }
  return named[code.toLowerCase()]??entity;
 });
}
function inlineMarkdown(text,keyPrefix){
 const pattern=/(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;
 const parts=[];let last=0,index=0,match;
 while((match=pattern.exec(text))){
  if(match.index>last)parts.push(text.slice(last,match.index));
  const token=match[0],key=`${keyPrefix}-${index++}`;
  if(token.startsWith('**')||token.startsWith('__'))parts.push(<strong key={key}>{token.slice(2,-2)}</strong>);
  else if(token.startsWith('`'))parts.push(<code key={key}>{token.slice(1,-1)}</code>);
  else parts.push(<em key={key}>{token.slice(1,-1)}</em>);
  last=pattern.lastIndex;
 }
 if(last<text.length)parts.push(text.slice(last));
 return parts;
}
function MarkdownContent({content}){
 const lines=decodeEntities(content||'').replace(/\r\n?/g,'\n').split('\n');
 const blocks=[];let index=0;
 const isList=line=>/^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(line);
 while(index<lines.length){
  if(!lines[index].trim()){index++;continue;}
  if(/^\s*```/.test(lines[index])){
   const code=[];index++;
   while(index<lines.length&&!/^\s*```/.test(lines[index]))code.push(lines[index++]);
   if(index<lines.length)index++;
   blocks.push(<pre key={`block-${blocks.length}`}><code>{code.join('\n')}</code></pre>);continue;
  }
  const heading=lines[index].match(/^\s{0,3}(#{1,6})\s+(.+)$/);
  if(heading){const Tag=`h${heading[1].length}`;blocks.push(<Tag key={`block-${blocks.length}`}>{inlineMarkdown(heading[2],`heading-${blocks.length}`)}</Tag>);index++;continue;}
  if(isList(lines[index])){
   const ordered=/^\s*\d+[.)]\s+/.test(lines[index]),items=[];
   while(index<lines.length&&isList(lines[index])){
    const item=lines[index++].replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/,'');
    items.push(<li key={`item-${items.length}`}>{inlineMarkdown(item,`list-${blocks.length}-${items.length}`)}</li>);
   }
   const List=ordered?'ol':'ul';blocks.push(<List key={`block-${blocks.length}`}>{items}</List>);continue;
  }
  const paragraph=[];
  while(index<lines.length&&lines[index].trim()&&!/^\s*```/.test(lines[index])&&!/^\s{0,3}#{1,6}\s+/.test(lines[index])&&!isList(lines[index]))paragraph.push(lines[index++]);
  blocks.push(<p key={`block-${blocks.length}`}>{paragraph.map((line,i)=><React.Fragment key={i}>{i>0&&<br/>}{inlineMarkdown(line,`paragraph-${blocks.length}-${i}`)}</React.Fragment>)}</p>);
 }
 return <div className="answer">{blocks}</div>;
}
export default function App(){
 const [docs,setDocs]=useState([]),[messages,setMessages]=useState([]);
 const [question,setQuestion]=useState(''),[busy,setBusy]=useState(false),[uploading,setUploading]=useState(false),[error,setError]=useState('');
 const end=useRef(null);
 useEffect(()=>{refresh()},[]); useEffect(()=>{end.current?.scrollIntoView({behavior:'smooth'})},[messages]);
 async function refresh(){try{let d=await apiResponse(await fetch(API+'/api/documents'));setDocs(d.documents||[])}catch(err){setError(connectionError(err))}}
 async function upload(e){let fs=[...e.target.files];if(!fs.length)return;setUploading(true);setError('');
  let form=new FormData();fs.forEach(f=>form.append('files',f));
  try{let d=await apiResponse(await fetch(API+'/api/documents/upload',{method:'POST',body:form}));
   setMessages(m=>[...m,{role:'assistant',content:'Indexed: '+d.uploaded.map(x=>x.filename+' ('+x.chunks+' chunks)').join(', ')+'. Ask away.'}]);await refresh()
  }catch(err){setError(connectionError(err))}finally{setUploading(false);e.target.value=''}}
 async function remove(name){try{await apiResponse(await fetch(API+'/api/documents/'+encodeURIComponent(name),{method:'DELETE'}));refresh()}catch(e){setError(connectionError(e))}}
 async function send(e){e.preventDefault();let q=question.trim();if(!q||busy)return;setMessages(m=>[...m,{role:'user',content:q}]);setQuestion('');setBusy(true);setError('');
  try{let d=await apiResponse(await fetch(API+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:q})}));setMessages(m=>[...m,{role:'assistant',content:d.answer,sources:d.sources||[]}])}
  catch(err){setMessages(m=>[...m,{role:'assistant',content:'Request failed: '+connectionError(err)}])}finally{setBusy(false)}}
 return <div className="layout">
  <aside className="sidebar">
   <div className="brand"><span className="brandIcon"><Sparkles/></span><div><b>DocuMind</b><small>YOUR DOCUMENT LIBRARY</small></div></div>
   <div className="libraryHeading"><span>LIBRARY</span><span className="count">{docs.length}</span></div>
   <label className={`upload ${uploading?'isUploading':''}`}>
    {uploading?<LoaderCircle className="spin"/>:<UploadCloud/>}
    <span>{uploading?'Adding files':'Add documents'}</span>
    <input type="file" accept=".pdf,.docx,.txt" multiple onChange={upload} disabled={uploading}/>
   </label>
   <p className="hint">PDF, DOCX or TXT - up to 15 MB</p>
   <div className="docs">
    {docs.length===0?<div className="empty"><FileText/><p>Your library is empty</p><small>Files you add will be ready to search here.</small></div>:docs.map(d=><div className="doc" key={d.name}><span className="docIcon"><FileText/></span><div className="docInfo"><b title={d.name}>{d.name}</b><small>{d.chunks} passages</small></div><button type="button" onClick={()=>remove(d.name)} title={`Remove ${d.name}`} aria-label={`Remove ${d.name}`}><Trash2/></button></div>)}
   </div>
   <div className="foot"><span className="onlineDot"/><span>Workspace ready</span></div>
  </aside>
  <main className="workspace">
   <header className="workspaceHeader">
    <div><small className="eyebrow">DOCUMENT WORKSPACE</small><h1>Ask your documents</h1><p>Find the detail you need, with its source attached.</p></div>
    <div className="status"><span className="onlineDot"/> Ready</div>
   </header>
   <section className="chat">
    {messages.length===0&&<div className="welcome"><div className="heroIcon"><Bot/></div><p className="welcomeKicker">{docs.length?'YOUR LIBRARY IS READY':'A CLEARER WAY TO FIND ANSWERS'}</p><h2>{docs.length?'What would you like to find?':'Start with a document'}</h2><p>{docs.length?'Ask a question in your own words. DocuMind will look through your files and show where the answer came from.':'Add a PDF, Word document or text file. Then ask a question and get an answer grounded in its contents.'}</p>{docs.length>0&&<div className="suggest">{['Summarize the key points','Explain a main concept','Find an important definition'].map(x=><button type="button" onClick={()=>setQuestion(x)} key={x}>{x}</button>)}</div>}</div>}
    {messages.map((m,i)=><article className={'message '+m.role} key={i}><div className="avatar">{m.role==='assistant'?<Sparkles/>:'YOU'}</div><div className="bubble"><small>{m.role==='assistant'?'DOCUMIND':'YOU'}</small>{m.role==='assistant'?<MarkdownContent content={m.content}/>:<p>{m.content}</p>}{m.sources?.length>0&&<div className="sources"><b>Sources</b>{m.sources.map((s,j)=><div className="source" key={j}><FileText/><div><strong>{s.document} - Page {s.page??'N/A'}</strong><small>{s.excerpt}</small></div><em>{s.score}</em></div>)}</div>}</div></article>)}
    {busy&&<article className="message assistant"><div className="avatar"><Sparkles/></div><div className="bubble"><small>DOCUMIND</small><p className="thinking"><LoaderCircle className="spin"/> Looking through your documents</p></div></article>}
    <div ref={end}/>
   </section>
   {error&&<div className="error" role="alert">{error}</div>}
   <form className="composer" onSubmit={send}><textarea rows="1" value={question} onChange={e=>setQuestion(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send(e)}}} placeholder={docs.length?'Ask a question about your files':'Add a document to begin'} aria-label="Ask a question"/><button aria-label="Send question" disabled={busy||!question.trim()}><Send/></button></form>
   <footer>Answers are based on your documents. Check the cited passages for context.</footer>
  </main>
 </div>
}
