"use strict";
const fs=require("node:fs");
const path=require("node:path");
const {createHash,randomUUID}=require("node:crypto");
const {execFile}=require("node:child_process");
const {promisify}=require("node:util");
const {pathToFileURL}=require("node:url");

const source="docs/game/interview/questions.json";
const page="docs/game/interview/index.html";
const letters="АБВ";

function validate(data) {
  const text=s=>typeof s==="string" && s.trim().length>0;
  if(!text(data?.game) || !text(data.concept) || !Array.isArray(data.questions))
    throw Error("Нужны название игры (game), описание концепта (concept) и список questions.");
  const ids=new Set();
  for(const item of data.questions){
    const {id,group,q,options,rec,why}=item||{};
    if(!Number.isSafeInteger(id) || id<1 || ids.has(id) || !text(group) || !text(q))
      throw Error("У каждого вопроса должны быть уникальный положительный номер, тема и текст.");
    if(!Array.isArray(options) || ![2,3].includes(options.length) || !options.every(text) ||
       new Set(options.map(s=>s.trim())).size!==options.length ||
       ![...letters.slice(0,options.length)].includes(rec) || !text(why))
      throw Error("Вопрос "+id+" требует 2–3 разных вариантов, букву рекомендации и обоснование.");
    ids.add(id);
  }
  return data;
}

function render(data) {
  const json=JSON.stringify(validate(data));
  const template=fs.readFileSync(path.join(__dirname,"interview.html"),"utf8");
  const key=createHash("sha256").update(json).digest("hex");
  return template.replace("__KEY__",key).replace("__DATA__",()=>json.replaceAll("<","\\u003c"));
}

// This skill is also installed on its own. Only read and write its fixed paths.
function build(root) {
  root=fs.realpathSync(root);
  for(const name of ["docs","docs/game","docs/game/interview",source]){
    if(fs.lstatSync(path.join(root,name)).isSymbolicLink())throw Error("Ссылка в пути интервью запрещена.");
  }
  const input=path.join(root,source), file=path.join(root,page);
  if(fs.statSync(input).size>2*1024*1024)throw Error("Размер questions.json превышает 2 МБ.");
  const html=render(JSON.parse(fs.readFileSync(input,"utf8").replace(/^\uFEFF/,"")));
  const tmp=file+"."+randomUUID()+".tmp";
  fs.writeFileSync(tmp,html,{flag:"wx"});
  try{fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}
  return file;
}

async function openPage(file) {
  const url=pathToFileURL(file).href;
  const [bin,...args]=process.platform==="win32"?["rundll32.exe","url.dll,FileProtocolHandler",url]:
    process.platform==="darwin"?["open",url]:["xdg-open",url];
  await promisify(execFile)(bin,args,{windowsHide:true,timeout:10000});
}

module.exports={source,page,build,render,openPage};
if(require.main===module){
  const file=build(process.argv[2]||".");
  console.log(file);
  openPage(file).catch(()=>{
    console.error("Не удалось запустить браузер. Откройте "+pathToFileURL(file).href);
    process.exitCode=1;
  });
}
