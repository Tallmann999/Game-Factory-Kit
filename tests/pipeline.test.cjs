const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {main} = require("../scripts/run-pipeline.cjs");
const {initialPlan,briefing,choosePlatform,extraSkills,checkDiagram,assetOffer,matchesPlatform} = require("../docs/pipeline/model.js");
const {composition} = require("../docs/pipeline/skills.js");

test("old standard routes keep authored data while moving the board before scope",()=>{
  const {upgradePlan,ordered}=require("../docs/pipeline/model.js");
  const plan=initialPlan();
  const old=["idea","research","concept","scope","platform","work-mode","board","build","qa","finish"];
  delete plan.workflowVersion;
  plan.edges.forEach((e,i)=>{e.from=old[i];e.to=old[i+1];});
  const board=plan.nodes.find(n=>n.id==="board");
  Object.assign(board,{x:750,y:600,description:"Моя доска",report:"Палитра выбрана"});
  const custom=structuredClone(plan);
  custom.edges.push({...custom.edges[0],id:"my-input",from:"concept",to:"qa"});
  assert.deepEqual(upgradePlan(structuredClone(custom)),custom);
  upgradePlan(plan);
  const expected=["idea","research","concept","board","scope","platform","work-mode","build","qa","finish"];
  assert.deepEqual(ordered(plan).map(n=>n.id),expected);
  assert.equal(board.description,"Моя доска");assert.equal(board.report,"Палитра выбрана");
  assert.equal(board.x,750);assert.equal(board.y,600);assert.ok(plan.nodes.every(n=>n.policy==="confirm"));
  assert.deepEqual(upgradePlan(structuredClone(plan)),plan);
});

test("stage tables cover the shipped manifest and follow the assigned lead",()=>{
  const plan=initialPlan();
  const names=new Set(plan.nodes.flatMap(node=>composition(node).map(skill=>skill.name)));
  assert.deepEqual(names,new Set(require("../kit.json").skills.map(skill=>skill.name)));
  const build=plan.nodes.find(node=>node.id==="build");
  build.agent="unity-mcp-orchestrator";
  assert.deepEqual(composition(build).filter(skill=>skill.lead).map(skill=>skill.name),[build.agent]);
  assert.equal(composition(build).filter(skill=>skill.name===build.agent).length,1);
});

test("3D prop creation is optional and a platform switch cannot enable a saved selection",()=>{
  const plan=initialPlan();
  const build=plan.nodes.find(n=>n.id==="build");
  const qa=plan.nodes.find(n=>n.id==="qa");
  const props="game-3d-props";
  for(const engine of ["Roblox","Unity","HTML / Web"]){
    choosePlatform(plan,engine,"Компьютер","3D");
    assert.ok(matchesPlatform(plan,build.id,props));
    assert.ok(!extraSkills(build,plan).includes(props));
    assert.ok(assetOffer(plan,build).length);
    assert.deepEqual(assetOffer(plan,qa),[]);
  }
  build.skills=[props];
  assert.ok(extraSkills(build,plan).includes(props));
  assert.ok(assetOffer(plan,build).length);
  for(const [engine,dimension] of [["HTML / Web","2D"],["Godot","3D"]]){
    choosePlatform(plan,engine,"Компьютер",dimension);
    assert.ok(!matchesPlatform(plan,build.id,props));
    assert.ok(!extraSkills(build,plan).includes(props));
    assert.deepEqual(assetOffer(plan,build),[]);
  }
});

test("disconnected and cyclic plans cannot be dispatched",()=>{
  const plan=initialPlan();
  const first=plan.edges.shift();
  assert.throws(()=>briefing(plan),/связи/);
  plan.edges.push(first,{...first,id:"loop",from:"scope",to:"concept"});
  assert.throws(()=>briefing(plan),/цикл/);
});

test("platform choice routes build and QA without leaking skills between engines",()=>{
  const p=initialPlan(),build=p.nodes.find(n=>n.id==="build"),qa=p.nodes.find(n=>n.id==="qa");
  assert.throws(()=>briefing(p),/На какой платформе/);
  build.skills=["phaser-animations","game-marketing"];
  choosePlatform(p,"HTML / Web","Телефон / планшет","2D");
  assert.ok(extraSkills(build,p).includes("phaser-scenes"));
  assert.ok(extraSkills(qa,p).includes("playwright"));
  assert.ok(extraSkills(build,p).includes("game-mobile"));
  build.status="done"; build.report="Первый раунд прошёл";
  choosePlatform(p,"Unity","Компьютер","3D");
  assert.equal(build.agent,"unity-mcp-orchestrator");
  assert.equal(build.status,"planned");
  assert.ok(extraSkills(qa,p).includes("unity-mcp-orchestrator"));
  assert.ok(extraSkills(build,p).includes("blender-core"));
  assert.ok(extraSkills(build,p).includes("game-marketing"));
  assert.doesNotMatch(briefing(p),/Подключить скилл: (phaser-|playwright|game-mobile)/);
  const restored=JSON.parse(JSON.stringify(p));
  checkDiagram(restored);assert.equal(briefing(restored),briefing(p));
  choosePlatform(p,"Roblox","Компьютер и мобильные","3D");
  assert.ok(extraSkills(build,p).includes("game-roblox-ui"));
  assert.ok(extraSkills(qa,p).includes("game-roblox-ui"));
  assert.ok(extraSkills(build,p).includes("scenario-roblox-expert"));
  assert.ok(extraSkills(qa,p).includes("scenario-roblox-performance"));
  build.skills.push("game-roblox-ui","scenario-roblox-expert","scenario-roblox-performance");
  choosePlatform(p,"HTML / Web","Компьютер","2D");
  assert.ok(!extraSkills(build,p).includes("game-roblox-ui"));
  assert.ok(!extraSkills(build,p).some(name=>name.startsWith("scenario-roblox-")));
});

test("Roblox diagnostic reaches QA only and asks before checking",()=>{
  const plan=initialPlan(), skill="game-roblox-playtest";
  const qa=plan.nodes.find(n=>n.id==="qa"), build=plan.nodes.find(n=>n.id==="build");
  qa.skills=[...(qa.skills??[]),skill];
  build.skills=[...(build.skills??[]),skill];
  assert.ok(!extraSkills(qa,plan).includes(skill));
  for (const dimension of ["2D","3D"]) {
    choosePlatform(plan,"Roblox","Компьютер",dimension);
    assert.ok(extraSkills(qa,plan).includes(skill));
    assert.ok(!extraSkills(build,plan).includes(skill));
    assert.match(briefing(plan),/Подключить скилл: game-roblox-playtest/);
    assert.match(composition(qa,extraSkills(qa,plan)).find(item=>item.name===skill).task,/ждёт разрешения/);
  }
  for (const engine of ["Unity","HTML / Web"]) {
    choosePlatform(plan,engine,"Компьютер","3D");
    assert.ok(!extraSkills(qa,plan).includes(skill));
    assert.doesNotMatch(briefing(plan),/Подключить скилл: game-roblox-playtest/);
  }
});

test("Roblox visual team reaches the board, build and QA briefs only for a confirmed Roblox route",()=>{
  const plan=initialPlan(),skill="game-roblox-visual-team";
  const stages=["board","build","qa"];
  const selected=()=>plan.nodes.filter(node=>extraSkills(node,plan).includes(skill)).map(node=>node.id);
  for(const id of stages){
    const node=plan.nodes.find(node=>node.id===id);
    assert.ok(composition(node).some(entry=>entry.name===skill));
    node.skills=[skill]; // A saved selection must respect later engine changes.
  }
  assert.deepEqual(selected(),[]);
  choosePlatform(plan,"Roblox","Компьютер","3D");
  for(const id of stages)plan.nodes.find(node=>node.id===id).skills=[];
  assert.deepEqual(selected(),stages);
  assert.equal(briefing(plan).split("Подключить скилл: "+skill).length-1,stages.length);
  for(const id of stages)plan.nodes.find(node=>node.id===id).skills=[skill];
  for(const engine of ["Unity","HTML / Web"]){
    choosePlatform(plan,engine,"Компьютер","3D");
    assert.deepEqual(selected(),[]);
    assert.ok(!briefing(plan).includes(skill));
  }
});

test("Roblox art direction owns the board and stays scoped across platform switches",()=>{
  const plan=initialPlan(),board=plan.nodes.find(n=>n.id==="board");
  const build=plan.nodes.find(n=>n.id==="build"),qa=plan.nodes.find(n=>n.id==="qa"),finish=plan.nodes.find(n=>n.id==="finish");
  const director="game-roblox-art-director",environment="scenario-roblox-environment";
  assert.ok(!extraSkills(board,plan).includes(director));
  choosePlatform(plan,"Roblox","Телефон / планшет","3D");
  assert.equal(board.agent,director);
  assert.equal(composition(board).filter(s=>s.name===director).length,1);
  for(const node of [build,qa,finish])assert.ok(extraSkills(node,plan).includes(director));
  for(const node of [build,qa])assert.ok(extraSkills(node,plan).includes(environment));
  assert.match(briefing(plan),/Подключить скилл: scenario-roblox-environment/);
  for(const node of [board,build,qa,finish])node.skills=[director,environment];
  choosePlatform(plan,"Roblox","Телефон / планшет","2D");
  assert.ok(extraSkills(build,plan).includes(director));
  assert.ok(!extraSkills(build,plan).includes(environment));
  for(const engine of ["HTML / Web","Unity","Godot"]){
    choosePlatform(plan,engine,"Компьютер","3D");
    assert.equal(board.agent,"game-art-director");
    for(const node of [board,build,qa,finish]){
      assert.ok(!extraSkills(node,plan).includes(director));
      assert.ok(!extraSkills(node,plan).includes(environment));
    }
    assert.doesNotMatch(briefing(plan),/Подключить скилл: (game-roblox-art-director|scenario-roblox-environment)/);
  }
  board.agent="Авторский арт-директор";
  choosePlatform(plan,"Roblox","Компьютер","3D");
  assert.equal(board.agent,"Авторский арт-директор");
  assert.ok(extraSkills(board,plan).includes(director));
});

test("Web 3D skills are selected automatically and do not follow a platform switch",()=>{
  const plan=initialPlan(),build=plan.nodes.find(n=>n.id==="build"),qa=plan.nodes.find(n=>n.id==="qa");
  const skills=["three-webgl-game","web-3d-asset-pipeline","game-playtest"];
  choosePlatform(plan,"HTML / Web","Компьютер","3D");
  assert.ok(extraSkills(build,plan).includes(skills[0]));
  assert.ok(extraSkills(build,plan).includes(skills[1]));
  assert.ok(extraSkills(qa,plan).includes(skills[2]));
  build.skills=[...skills];qa.skills=[...skills];
  for(const [engine,dimension] of [["HTML / Web","2D"],["Unity","3D"],["Roblox","3D"]]){
    choosePlatform(plan,engine,"Компьютер",dimension);
    for(const node of [build,qa])assert.ok(!extraSkills(node,plan).some(name=>skills.includes(name)));
  }
});

test("a stage waits for consent and passes its accepted result to the next agent", async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"gfk-run-"));
  const file=path.join(dir,"plan.json");
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const plan=initialPlan();
  plan.nodes[0].policy="confirm";
  plan.nodes[0].skills=["game-design"];
  choosePlatform(plan,"Unity","Компьютер","2D");
  assert.match(briefing(plan),/Подключить скилл: game-design/);
  fs.writeFileSync(file,JSON.stringify(plan));
  const args=[file,"--project",dir];
  const read=()=>JSON.parse(fs.readFileSync(file,"utf8"));
  const prompts=[];
  const services={ask:async()=>"нет",launch:(cwd,prompt)=>{
    assert.equal(cwd,fs.realpathSync(dir)); if(!prompts.length)fs.writeFileSync(path.join(dir,"idea.md"),"Игрок ведёт лодку."); prompts.push(prompt);return {status:0};
  }};
  await main(args,services);
  assert.equal(prompts.length,0);
  assert.equal(read().nodes[0].status,"planned");
  await assert.rejects(main([...args,"--stage","research"],services),/входы/);
  const answers=["да","1","Проверено: docs/game/idea.md"];
  services.ask=async()=>answers.shift();
  await main(args,services);
  assert.equal(read().nodes[0].status,"done");
  assert.match(prompts[0],/game-creator/);
  assert.match(prompts[0],/Подключить скилл: game-design/);
  services.ask=async()=>"";
  await main(args,services);
  assert.equal(prompts.length,1);
  const consent=["да",""];services.ask=async()=>consent.shift();
  await main(args,services);
  assert.match(prompts[1],/game-market-research/);
  assert.match(prompts[1],/Проверено: docs\/game\/idea.md/);
  assert.equal(read().nodes[1].status,"active");
  assert.ok(!fs.existsSync(file+".lock"));
});

test("CLI asks for a platform in a legacy plan and uses it for the following build",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"gfk-platform-"));
  const file=path.join(dir,"plan.json");
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const plan=initialPlan();
  plan.nodes=plan.nodes.filter(n=>n.id!=="work-mode");
  plan.edges=plan.edges.filter(e=>e.to!=="work-mode");
  for(const edge of plan.edges) if(edge.from==="work-mode") edge.from="platform";
  delete plan.modeGateVersion;
  delete plan.workflowVersion;
  for(const n of plan.nodes)n.policy="clarify";
  for (const node of plan.nodes) {
    if (["idea","research","concept","scope","board"].includes(node.id)) node.status="done";
  }
  const legacy=JSON.stringify(plan);
  fs.writeFileSync(file,legacy);
  const args=[file,"--project",dir];
  let questions=[], answers=["1",""], prompts=[];
  const services={ask:async q=>{questions.push(q);return answers.shift();},
    launch:(cwd,prompt)=>{prompts.push(prompt);return {status:0};}};
  await main(args,services);
  assert.equal(fs.readFileSync(file,"utf8"),legacy);
  assert.match(questions[0],/На какой платформе/);
  answers=["1","2","1"];
  await main(args,services);
  assert.equal(prompts.length,0);
  assert.equal(JSON.parse(fs.readFileSync(file)).nodes.find(n=>n.id==="platform").status,"done");
  answers=[""];
  await main(args,services);
  assert.match(prompts[0],/HTML \/ Web · Телефон \/ планшет · 2D/);
  assert.match(prompts[0],/Подключить скилл: phaser-scenes/);
  assert.match(prompts[0],/Подключить скилл: game-mobile/);
});
