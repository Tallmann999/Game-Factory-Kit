"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {randomUUID}=require("node:crypto");
const {initialize,read,snapshot}=require("../scripts/project.cjs");
const runs=require("../scripts/stage-run.cjs");
const {build,render,source,page}=require("../skills/game-design/scripts/interview.cjs");

const question={id:11,group:"Маршрут",q:"Как узнать глубину?",options:["По карте","По цвету воды"],rec:"Б",why:"Можно следить за курсом."};
const data={game:"Штурман",concept:"Вывести корабль из бухты.",questions:[question]};

function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"gfk-interview-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  initialize(root);
  const write=(name,body)=>{
    const dest=path.join(root,"docs/game",name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,body);
  };
  write("idea.md","Игрок ищет путь по звёздам.");
  write("research.md","Сравнение навигации. https://example.org/game — проверить, вернётся ли игрок в порт.");
  write("state.json",JSON.stringify({idea_revision:1,research_revision:1,research_status:"done",research_decision:"keep"}));
  const launch=()=>runs.start(root,{...read(root),stageId:"concept",requestId:randomUUID(),action:"interview"},
    ()=>({pid:process.pid,begin(){}})).run;
  return {root,write,launch};
}
test("a recommendation must exist and match an option, data cannot close the script tag",()=>{
  for(const item of [{rec:"В"},{rec:""},{why:" "},{options:["A"]},{options:["A","A"]}]){
    assert.throws(()=>render({...data,questions:[{...question,...item}]}),/обоснование/);
  }
  assert.throws(()=>render({...data,questions:[question,question]}),/номер/);
  const html=render({...data,game:"</script><img src=x>"});
  assert.ok(!html.includes("<img src=x>"));
  assert.match(html,/\\u003c\/script>/);
  assert.match(render({...data,questions:[]}),/Открытых вопросов нет/);
});
test("interview needs a described concept and opens the generated HTML once without signing",async t=>{
  const {root,write,launch}=fixture(t);
  write("concept.md",fs.readFileSync(path.resolve(__dirname,"../skills/game-creator/assets/templates/concept.md")));
  assert.throws(launch,/описание концепта/);
  write("concept.md",data.concept+"\nСтатус: черновик");
  const job=launch(),opened=[];
  await runs.perform(root,"concept",job.id,async(dir,job,startThread)=>{
    assert.match(job.prompt,/action=interview/);
    assert.match(job.prompt,/concept\.md/);
    startThread(randomUUID());
    write("interview/questions.json",JSON.stringify(data));
    return {status:"done",summary:"Вопросы собраны.",documents:[source],remaining:"",progress:100};
  },()=>opened.push("chat"),false,file=>opened.push(file));
  assert.deepEqual(opened,[path.join(root,page)]);
  assert.equal(fs.readFileSync(opened[0],"utf8"),render(data));
  const state=snapshot(root);
  assert.equal(state.stageRuns.concept.status,"waiting");
  assert.ok(state.stages.concept.percent<100);
  assert.ok(state.stages.concept.documents.includes(page));
  write("interview/questions.json","{}");
  assert.throws(()=>build(root),/название игры/);
  assert.equal(fs.readFileSync(opened[0],"utf8"),render(data));
});
test("change of concept during generation blocks stale results",async t=>{
  const {root,write,launch}=fixture(t);
  write("concept.md",data.concept);
  const job=launch();
  await runs.perform(root,"concept",job.id,async()=>{
    write("concept.md","Другая механика.");
    write("interview/questions.json",JSON.stringify(data));
    return {status:"waiting",summary:"Готово",documents:[source],remaining:"",progress:40};
  },undefined,false,()=>assert.fail("stale"));
  assert.match(runs.load(root,"concept").message,/Концепт изменился/);
  assert.equal(fs.existsSync(path.join(root,page)),false);
});
test("an existing HTML concept works even when the OS browser handler fails",async t=>{
  const {root,write,launch}=fixture(t);
  const name="docs/game/Описание.html";
  write("Описание.html","<h1>"+data.game+"</h1><p>"+data.concept+"</p>");
  write("state.json",JSON.stringify({idea_revision:1,research_revision:1,research_status:"done",research_decision:"keep",main_concept:name}));
  const job=launch();
  await runs.perform(root,"concept",job.id,async(dir,current)=>{
    assert.ok(current.prompt.includes(name));
    write("interview/questions.json",JSON.stringify(data));
    return {status:"waiting",summary:"Две альтернативы",documents:[source],remaining:"",progress:25};
  },undefined,false,()=>{throw Error("no browser");});
  const result=runs.load(root,"concept");
  assert.equal(result.status,"waiting");
  assert.equal(result.opening.status,"failed");
  assert.ok(result.opening.message.includes(path.join(root,page)));
  assert.ok(fs.existsSync(path.join(root,page)));
});
