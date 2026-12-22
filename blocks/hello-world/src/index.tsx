import {useState,useEffect,useRef} from 'react'
import ReactDOM from 'react-dom/client'
import {NotionCustomBlock, useQuerySubscription} from '@notionhq/custom-blocks/react'
import {NotionDataSource} from '@notionhq/custom-blocks/data-sources'
import {createPage} from '@notionhq/custom-blocks/pages'
import '@notionhq/custom-blocks/nds.css'
import '@notionhq/custom-blocks/scrollbars.css'
import './index.css'

type Opt={text:string,explanation:string,correct:boolean,match?:string}
type Q={id:string,type:string,prompt:string,options:Opt[]}
type Quiz={questions:Q[],pass:number,timer:number,hide:boolean,theme:string}
const types=['Multiple choice','True / false','Select all','Match pairs','Pick best','Free text']
const themes=['mint','butter','sky','peach','lavender']
const tones:Record<string,string>={mint:'green',butter:'yellow',sky:'blue',peach:'orange',lavender:'purple'}
const tone=(t:string)=>tones[t]||'gray'
const uid=()=>Math.random().toString(36).slice(2,10)
const option=(text=''):Opt=>({text,explanation:'',correct:false,match:''})
const question=(type='Multiple choice'):Q=>({id:uid(),type,prompt:'',options:type==='True / false'?[option('True'),option('False')]:type==='Free text'?[]:[option(),option()]})
const empty=():Quiz=>({questions:[question()],pass:1,timer:0,hide:false,theme:'mint'})
const text=(p:any)=>p?.type==='title'?p.title.map((x:any)=>x.plainText??x.plain_text??x.text?.content??'').join(''):p?.type==='rich_text'?(p.richText??p.rich_text).map((x:any)=>x.plainText??x.plain_text??x.text?.content??'').join(''):''
const get=(p:any,key:string)=>p.getPropertyByKey(key)
const parse=(s:string,fallback:any)=>{try{return JSON.parse(s)||fallback}catch{return fallback}}
const rt=(s:string)=>({type:'rich_text' as const,richText:(s.match(/[\s\S]{1,1800}/g)||[]).map(content=>({type:'text',text:{content}}))})
const title=(s:string)=>({type:'title' as const,title:[{type:'text',text:{content:s}}]})
const sources={quizzes:NotionDataSource.fromKey('quizzes'),results:NotionDataSource.fromKey('results')}
const row=(item:any)=>({id:item.page.target.pageId, getPropertyByKey:(key:string)=>item.data.getPropertyByKey(key), updateByKey:(args:any)=>item.page.updateByKey(args)})
function App(){
 const quizQuery=useQuerySubscription(sources.quizzes.createQuery(),{limit:999}); const resultQuery=useQuerySubscription(sources.results.createQuery(),{limit:999});
 const quizzes={...quizQuery,items:quizQuery.items.map(row)}; const results={...resultQuery,items:resultQuery.items.map(row)};
 const [screen,setScreen]=useState<'home'|'edit'|'take'|'review'>('home'); const [tab,setTab]=useState<'editor'|'results'|'settings'>('editor');
 const [currentId,setCurrentId]=useState<string|null>(null); const [name,setName]=useState(''); const [quiz,setQuiz]=useState<Quiz>(empty()); const [published,setPublished]=useState(false); const [idx,setIdx]=useState(0); const [search,setSearch]=useState(''); const [busy,setBusy]=useState(false); const [err,setErr]=useState('');
 const current:any=currentId?quizzes.items.find(x=>x.id===currentId)??null:null; const expired=useRef(false); const [answers,setAnswers]=useState<any>({}); const [deadline,setDeadline]=useState(0); const [now,setNow]=useState(Date.now()); const [outcome,setOutcome]=useState<any>(null); const [from,setFrom]=useState('');const [to,setTo]=useState('');const [detail,setDetail]=useState<any>(null);
 const rowquiz=(r:any)=>({...empty(),...parse(text(get(r,'data')),empty())});
 const rows=results.items.filter(r=>text(get(r,'quiz'))===current?.id).filter(r=>{const p=get(r,'submitted');const d=p?.type==='date'?p.date?.start||'':'';return (!from||d.slice(0,10)>=from)&&(!to||d.slice(0,10)<=to)})
 const change=(patch:Partial<Quiz>)=>setQuiz(q=>({...q,...patch}));
 const patchQ=(patch:Partial<Q>)=>change({questions:quiz.questions.map((q,i)=>i===idx?{...q,...patch}:q)});
 const patchOpt=(n:number,patch:Partial<Opt>)=>patchQ({options:quiz.questions[idx].options.map((o,i)=>i===n?{...o,...patch}:o)});
 const open=(r:any)=>{setCurrentId(r.id);setName(text(get(r,'name')));setQuiz(rowquiz(r));setPublished(!!get(r,'published')?.checkbox);setIdx(0);setTab('editor');setScreen('edit');setErr('')}
 const valid=()=>{if(!name.trim())return 'Give this quiz a name.'; if(!quiz.questions.length)return 'Add at least one question.';for(const q of quiz.questions){if(!q.prompt.trim())return 'Each question needs a prompt.';if(q.type!=='Free text'&&(q.options.length<2||q.options.some(o=>!o.text.trim())))return 'Add at least two non-empty choices to each scored question.';if(q.type==='Match pairs'&&q.options.some(o=>!o.match?.trim()))return 'Enter a matching answer for every pair.';if(q.type!=='Free text'&&q.type!=='Match pairs'&&!q.options.some(o=>o.correct))return 'Mark at least one correct answer for each scored question.'} const total=quiz.questions.filter(q=>q.type!=='Free text').length;if(quiz.pass<0||quiz.pass>total)return `Pass mark must be between 0 and ${total}.`;return ''}
 async function save(pub=published){let v=pub?valid():!name.trim()?'Give this quiz a name.':'';if(v){setErr(v);return false}setBusy(true);setErr('');try{const properties={name:title(name.trim()),data:rt(JSON.stringify(quiz)),published:{type:'checkbox' as const,checkbox:pub}};if(currentId&&!current)throw new Error('This quiz is still syncing. Try again in a moment.');if(current){const r=await current.updateByKey({properties});if(r.status==='error')throw new Error(r.error.message)}else{const r=await createPage({parent:sources.quizzes,properties});if(r.status==='error')throw new Error(r.error.message);setCurrentId(r.page.target.pageId)}setPublished(pub);return true}catch(e){setErr(String(e));return false}finally{setBusy(false)}}
 const start=async()=>{if(!await save(true))return;expired.current=false;setAnswers({});setIdx(0);setNow(Date.now());setDeadline(quiz.timer>0?Date.now()+quiz.timer*60000:0);setOutcome(null);setScreen('take')};
 async function submit(){if(busy)return;setBusy(true);setErr('');const breakdown=quiz.questions.map(q=>{const a=answers[q.id];let correct:null|boolean=null;if(q.type==='Match pairs')correct=q.options.every((o,i)=>(a||{})[i]?.trim().toLowerCase()===o.match?.trim().toLowerCase());else if(q.type!=='Free text'){const expected=q.options.map((o,i)=>o.correct?i:-1).filter(i=>i>=0);const selected=Array.isArray(a)?a:typeof a==='number'?[a]:[];correct=expected.length===selected.length&&expected.every(i=>selected.includes(i))}return {question:q.prompt,type:q.type,answer:a??'',correct,options:q.options}});const count=breakdown.filter(b=>b.correct===true).length,total=breakdown.filter(b=>b.correct!==null).length,passed=count>=quiz.pass;const result={count,total,passed,breakdown,hide:quiz.hide};try{const res=await createPage({parent:sources.results,properties:{name:title(`${name} · ${new Date().toLocaleString()}`),quiz:rt(currentId||''),data:rt(JSON.stringify(result)),score:{type:'number',number:total?Math.round(count/total*100):0},passed:{type:'checkbox',checkbox:passed},submitted:{type:'date',date:{start:new Date().toISOString()}}}});if(res.status==='error')throw new Error(res.error.message);setOutcome(result);setScreen('review')}catch(e){setErr('Could not save the attempt: '+String(e))}finally{setBusy(false)}}
 useEffect(()=>{if(screen!=='take'||!deadline)return;const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t)},[screen,deadline]);
 useEffect(()=>{if(screen==='take'&&deadline&&now>=deadline&&!busy&&!expired.current){expired.current=true;void submit()}},[now,screen,deadline]);
 const q=quiz.questions[idx]; const errors=quizzes.error||results.error;
 const newQuiz=()=>{setCurrentId(null);setName('');setQuiz(empty());setPublished(false);setIdx(0);setTab('editor');setScreen('edit');setErr('')};
 const home=()=>{setScreen('home');setCurrentId(null);setErr('')};
 const pill=(on:boolean,yes='Published',no='Draft')=><span className="pill" data-bg-theme={on?'green':'gray'} data-content-theme={on?'green':'gray'}><i/>{on?yes:no}</span>;
 const answerText=(b:any)=>Array.isArray(b.answer)?b.answer.map((j:number)=>b.options[j]?.text||String(j)).join(', '):typeof b.answer==='number'?b.options[b.answer]?.text:typeof b.answer==='object'&&b.answer?Object.entries(b.answer).map(([j,v])=>`${b.options[Number(j)]?.text||j}: ${v}`).join(', '):String(b.answer||'No answer');
 const fmt=(r:any)=>{const p=get(r,'submitted');const d=p?.type==='date'?p.date?.start||'':'';if(!d)return '—';const t=new Date(d.length<=10?d+'T12:00:00':d);return isNaN(+t)?d:t.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})};
 if(errors)return <main><div className="callout" data-bg-theme="red" data-content-theme="red"><span>⚠️</span><div>Unable to access the quiz databases: {errors.message}. Check your access and bindings.</div></div></main>
 return <main>
 {screen!=='home'&&<nav className="crumbs" aria-label="Breadcrumb"><button className="ghost" onClick={home}>Quizzes</button><span>/</span><span className="crumb-current">{name||'Untitled quiz'}</span></nav>}
 {err&&<div className="callout" data-bg-theme="red" data-content-theme="red" role="alert"><span>⚠️</span><div>{err}</div><button className="icon" aria-label="Dismiss" onClick={()=>setErr('')}>×</button></div>}
 {quizzes.hasMore||results.hasMore?<div className="callout"><span>ℹ️</span><div>Only the first 999 rows are shown. Results and totals may be incomplete.</div></div>:null}
 {screen==='home'&&<>
  <div className="viewbar">
   <div className="viewtabs"><span className="viewtab selected">▦ Gallery</span></div>
   <div className="viewactions"><input className="search" placeholder="Search…" aria-label="Search quizzes" value={search} onChange={e=>setSearch(e.target.value)}/><button className="primary" data-theme="blue" onClick={newQuiz}>New quiz</button></div>
  </div>
  <div className="callout"><span>💡</span><div>Workspace practice only. Quiz content and answers are visible to people with database access. Not suitable for secure certification or public anonymous sharing.</div></div>
  <div className="gallery">
   {quizzes.items.filter(r=>text(get(r,'name')).toLowerCase().includes(search.toLowerCase())).map(r=>{const d=rowquiz(r),n=results.items.filter(x=>text(get(x,'quiz'))===r.id).length;return <button className="card" key={r.id} onClick={()=>open(r)}>
    <div className="cardpreview" data-bg-theme={tone(d.theme)} data-content-theme={tone(d.theme)}><div className="mini"><b>{d.questions?.[0]?.prompt||'Untitled question'}</b>{(d.questions?.[0]?.options||[]).slice(0,3).map((o:Opt,i:number)=><div key={i}>{o.text||'Answer option'}</div>)}</div></div>
    <div className="cardbody"><div className="cardtitle">📝 {text(get(r,'name'))||'Untitled quiz'}</div><div className="cardprops">{pill(!!get(r,'published')?.checkbox)}<span className="meta">{n===0?'No attempts':`${n} attempt${n===1?'':'s'}`}</span><span className="meta">{d.questions?.length||0} question{d.questions?.length===1?'':'s'}</span></div></div>
   </button>})}
   <button className="card newcard" onClick={newQuiz}>＋ New quiz</button>
  </div>
 </>}
 {screen==='edit'&&<>
  <div className="pagehead">
   <input className="titleinput" aria-label="Quiz title" value={name} onChange={e=>setName(e.target.value)} placeholder="Untitled quiz"/>
   <div className="pagemeta">{pill(published)}<span className="meta">{quiz.questions.length} question{quiz.questions.length===1?'':'s'}</span><div className="actions"><button className="secondary" onClick={()=>void save()} disabled={busy}>Save</button><button className={published?'secondary':'primary'} data-theme={published?undefined:'blue'} onClick={()=>void save(!published)} disabled={busy}>{published?'Unpublish':'Publish'}</button></div></div>
  </div>
  <nav className="viewtabs underline" aria-label="Quiz sections">{(['editor','results','settings'] as const).map(x=><button className={'viewtab'+(tab===x?' selected':'')} key={x} onClick={()=>setTab(x)}>{x[0].toUpperCase()+x.slice(1)}</button>)}</nav>
  {tab==='editor'&&<div className="editor">
   <aside><div className="asidehead"><span>Questions</span><span>{quiz.questions.length}</span></div>
    {quiz.questions.map((item,i)=><button key={item.id} className={'qrow'+(i===idx?' active':'')} draggable onDragStart={e=>e.dataTransfer.setData('text/plain',String(i))} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const a=Number(e.dataTransfer.getData('text/plain'));if(Number.isInteger(a)&&a>=0&&a<quiz.questions.length){const list=[...quiz.questions];const [m]=list.splice(a,1);list.splice(i,0,m);change({questions:list});setIdx(i)}}} onClick={()=>setIdx(i)}><span className="grip" aria-hidden>⋮⋮</span><span className="qnum">{i+1}</span><span className="qtext">{item.prompt||'Untitled question'}</span></button>)}
    <button className="addrow" onClick={()=>{change({questions:[...quiz.questions,question()]});setIdx(quiz.questions.length)}}>＋ Add question</button>
   </aside>
   <section className="canvas">{q&&<div className="questionedit">
    <div className="editmeta"><span className="meta">Question {idx+1} of {quiz.questions.length}</span><select aria-label="Question type" value={q.type} onChange={e=>patchQ({type:e.target.value,options:e.target.value==='True / false'?[option('True'),option('False')]:e.target.value==='Free text'?[]:[option(),option()]})}>{types.map(t=><option key={t}>{t}</option>)}</select></div>
    <textarea className="prompt" aria-label="Question prompt" placeholder="Write your question…" value={q.prompt} onChange={e=>patchQ({prompt:e.target.value})}/>
    <p className="hint">{q.type==='Free text'?'Responses are recorded but not scored.':q.type==='Match pairs'?'Enter each prompt and its matching answer. Responses must match exactly (ignoring case).':'Choose the correct answer and add optional explanations.'}</p>
    <div className="options">{q.options.map((o,i)=><div className="optionedit" key={i}>
     <div className="optionline">{q.type!=='Match pairs'&&<button className={'check'+(o.correct?' checked':'')+(q.type==='Select all'?' square':'')} data-bg-theme={o.correct?'green':undefined} data-content-theme={o.correct?'green':undefined} aria-label={`Mark option ${i+1} ${o.correct?'incorrect':'correct'}`} onClick={()=>patchQ({options:q.options.map((x,j)=>({...x,correct:j===i?!x.correct:(q.type==='Select all'?x.correct:false)}))})}>{o.correct?'✓':''}</button>}
      <input aria-label={`Option ${i+1}`} placeholder={q.type==='Match pairs'?'Prompt':'Answer option'} value={o.text} onChange={e=>patchOpt(i,{text:e.target.value})}/>
      {q.type==='Match pairs'&&<><span className="meta">→</span><input aria-label={`Match ${i+1}`} placeholder="Matching answer" value={o.match||''} onChange={e=>patchOpt(i,{match:e.target.value})}/></>}
      <button className="icon" aria-label={`Remove option ${i+1}`} onClick={()=>patchQ({options:q.options.filter((_,j)=>j!==i)})}>×</button></div>
     <input className="explain" aria-label={`Explanation for option ${i+1}`} placeholder="Add an explanation (optional)" value={o.explanation} onChange={e=>patchOpt(i,{explanation:e.target.value})}/>
    </div>)}</div>
    {q.type!=='Free text'&&q.type!=='True / false'&&<button className="addrow" onClick={()=>patchQ({options:[...q.options,option()]})}>＋ Add {q.type==='Match pairs'?'pair':'option'}</button>}
    <div className="bottomrow"><button className="ghost" onClick={()=>{const qs=[...quiz.questions];qs.splice(idx+1,0,{...q,id:uid(),options:q.options.map(o=>({...o}))});change({questions:qs});setIdx(idx+1)}}>Duplicate</button><button className="ghost danger" onClick={()=>{if(quiz.questions.length<=1)return;const qs=quiz.questions.filter((_,i)=>i!==idx);change({questions:qs});setIdx(Math.max(0,idx-1))}}>Delete question</button></div>
   </div>}</section>
  </div>}
  {tab==='settings'&&<div className="section">
   <div className="props">
    <label className="prop"><span className="propname">Pass mark<small>Scored questions answered correctly</small></span><input type="number" min="0" value={quiz.pass} onChange={e=>change({pass:Number(e.target.value)})}/></label>
    <label className="prop"><span className="propname">Time limit (min)<small>0 means no timer. Client-side, not tamper-proof.</small></span><input type="number" min="0" value={quiz.timer} onChange={e=>change({timer:Math.max(0,Number(e.target.value))})}/></label>
    <label className="prop"><span className="propname">Hide answers<small>Display preference only; database readers can access quiz data.</small></span><span className="propvalue"><input type="checkbox" checked={quiz.hide} onChange={e=>change({hide:e.target.checked})}/> Hide correct answer labels in review</span></label>
    <div className="prop"><span className="propname">Color</span><div className="swatches">{themes.map(t=><button key={t} aria-label={t} title={tone(t)} data-bg-theme={tone(t)} className={quiz.theme===t?'chosen':''} onClick={()=>change({theme:t})}/>)}</div></div>
   </div>
   <div className="callout"><span>ℹ️</span><div>Public links, sign-in screens and enforceable attempt limits are not available in a Notion custom page. Publishing only marks the quiz ready for workspace practice.</div></div>
  </div>}
  {tab==='results'&&<div className="section">
   <div className="resultbar"><div className="filters"><label>From <input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To <input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div><button className="primary" data-theme="blue" disabled={!current||!published} onClick={()=>void start()}>Take quiz</button></div>
   {!published&&<p className="hint">Save and publish the quiz to start a workspace practice attempt.</p>}
   <div className="stats"><div><span>Attempts</span><strong>{rows.length}</strong></div><div><span>Pass rate</span><strong>{rows.length?Math.round(rows.filter(r=>get(r,'passed')?.checkbox).length/rows.length*100)+'%':'—'}</strong></div><div><span>Average score</span><strong>{rows.length?Math.round(rows.reduce((a,r)=>a+(get(r,'score')?.number||0),0)/rows.length)+'%':'—'}</strong></div></div>
   <div className="table" role="table" aria-label="Attempts">
    <div className="tr th" role="row"><span>Aa Name</span><span># Score</span><span>Status</span><span>Submitted</span></div>
    {!rows.length?<div className="empty">No attempts in this date range yet.</div>:rows.map(r=><div key={r.id}><button className={'tr'+(detail?.id===r.id?' open':'')} role="row" onClick={()=>setDetail(detail?.id===r.id?null:r)}><span className="cellname">{text(get(r,'name'))}</span><span>{get(r,'score')?.number??0}%</span><span>{pill(!!get(r,'passed')?.checkbox,'Passed','Not passed')}</span><span className="meta">{fmt(r)}</span></button>
     {detail?.id===r.id&&<div className="detail">{(parse(text(get(detail,'data')),{breakdown:[]}).breakdown||[]).length?(parse(text(get(detail,'data')),{breakdown:[]}).breakdown||[]).map((b:any,i:number)=><div className="detailrow" key={i}><span>{i+1}. {b.question}</span><span className="meta">{answerText(b)}</span>{pill(b.correct===true,'Correct',b.correct===null?'Unscored':'Incorrect')}</div>):<div className="meta">No response details recorded.</div>}</div>}
    </div>)}
   </div>
  </div>}
 </>}
 {screen==='take'&&q&&<div className="take">
  <div className="takehead"><button className="ghost" onClick={()=>{setScreen('edit');setTab('results')}}>← Exit practice</button><span className="meta">Question {idx+1} of {quiz.questions.length}</span><span className="meta">{deadline?`⏱ ${Math.max(0,Math.ceil((deadline-now)/60000))} min left`:'No time limit'}</span></div>
  <div className="progress"><i style={{width:`${(idx+1)/quiz.questions.length*100}%`}}/></div>
  <div className="takecard" data-bg-theme={tone(quiz.theme)} data-content-theme={tone(quiz.theme)}>
   <span className="meta">{q.type}</span><h2>{q.prompt}</h2>
   {q.type==='Free text'?<textarea aria-label="Your response" placeholder="Type your response…" value={answers[q.id]||''} onChange={e=>setAnswers({...answers,[q.id]:e.target.value})}/>:q.type==='Match pairs'?q.options.map((o,i)=><label className="pair" key={i}><span>{o.text}</span><input aria-label={`Match for ${o.text}`} placeholder="Type matching answer" value={answers[q.id]?.[i]||''} onChange={e=>setAnswers({...answers,[q.id]:{...answers[q.id],[i]:e.target.value}})}/></label>):q.options.map((o,i)=><label className="answer" key={i}><input type={q.type==='Select all'?'checkbox':'radio'} name={q.id} checked={q.type==='Select all'?(answers[q.id]||[]).includes(i):answers[q.id]===i} onChange={e=>setAnswers({...answers,[q.id]:q.type==='Select all'?(e.target.checked?[...(answers[q.id]||[]),i]:(answers[q.id]||[]).filter((x:number)=>x!==i)):i})}/>{o.text}</label>)}
  </div>
  <div className="takectrl"><button className="secondary" disabled={!idx} onClick={()=>setIdx(idx-1)}>Previous</button>{idx<quiz.questions.length-1?<button className="primary" data-theme="blue" onClick={()=>setIdx(idx+1)}>Next</button>:<button className="primary" data-theme="blue" disabled={busy} onClick={()=>void submit()}>Submit answers</button>}</div>
 </div>}
 {screen==='review'&&outcome&&<div className="section review">
  <div className="callout" data-bg-theme={outcome.passed?'green':'orange'} data-content-theme={outcome.passed?'green':'orange'}><span>{outcome.passed?'🎉':'📚'}</span><div><b>{outcome.passed?'Nice work!':'Keep learning.'}</b> You scored {outcome.count} of {outcome.total} scored questions. {outcome.passed?'You passed.':'You did not meet the pass mark.'}</div></div>
  <div className="sectionhead"><h3>Answer review</h3><button className="secondary" onClick={()=>{setScreen('edit');setTab('results')}}>Back to results</button></div>
  {outcome.breakdown.map((b:any,i:number)=><div className="reviewitem" key={i}>
   <div className="reviewq"><b>{i+1}. {b.question}</b>{pill(b.correct===true,'Correct',b.correct===null?'Unscored':'Incorrect')}</div>
   {b.type==='Free text'?<p className="meta">{b.answer||'No answer'}</p>:b.type==='Match pairs'?<p className="meta">Your matches: {Object.entries(b.answer||{}).map(([j,v])=>`${b.options[Number(j)]?.text||j}: ${v}`).join(', ')||'No answer'}</p>:b.options.map((o:Opt,j:number)=>{const mine=Array.isArray(b.answer)?b.answer.includes(j):b.answer===j;const right=!outcome.hide&&o.correct;return <div className="reviewopt" key={j}><span>{o.text}</span>{mine&&<span className="tag" data-bg-theme="blue" data-content-theme="blue">Your answer</span>}{right&&<span className="tag" data-bg-theme="green" data-content-theme="green">Correct answer</span>}{o.explanation&&<p className="meta">{o.explanation}</p>}</div>})}
  </div>)}
 </div>}
 </main>
}
const root=document.getElementById('root');if(!root)throw Error('Missing root');ReactDOM.createRoot(root).render(<NotionCustomBlock><App/></NotionCustomBlock>)
