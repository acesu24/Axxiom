import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compileExpression,expressionTree} from "../src/shared/expression.js";
import {blankStudio,applyStudioCommands,validateStudioScene} from "../src/shared/studio-engine.js";
import {studioRequestSchema} from "../src/shared/studio.js";
import {evaluateModel} from "../src/shared/parameters.js";

test("math formatting shares precedence, grouping and function arguments with evaluation",()=>{
  const source="sqrt((x+2)^2)/-2^3";
  const tree=expressionTree(source);
  assert.equal(tree.token,"/");
  assert.equal(tree.children[0].token,"sqrt");
  assert.equal(tree.children[0].children[0].children[0].token,"(");
  assert.equal(tree.children[1].token,"-");
  assert.equal(tree.children[1].children[0].token,"^");
  assert.equal(compileExpression(source)(()=>2),-.5);
  tree.children.length=0;
  assert.equal(expressionTree(source).children.length,2);
  assert.equal(expressionTree("hypot(a,b)").children.length,2);
  assert.throws(()=>expressionTree("<img src=x>"));
});

test("learner equations track verified model results and reject broken references",()=>{
  const commands=JSON.parse(readFileSync("docs/benchmarks/equations.json","utf8"));
  const scene=applyStudioCommands(blankStudio(),studioRequestSchema.parse({baseRevision:0,commands}));
  assert.deepEqual(validateStudioScene(JSON.parse(JSON.stringify(scene))),scene);
  const changed=applyStudioCommands(scene,{baseRevision:1,commands:[{op:"set",name:"D",value:.6}]});
  const old=evaluateModel(scene.model!),next=evaluateModel(changed.model!);
  assert.equal(next.get("A")*4,old.get("A"));
  assert.equal(next.get("V"),old.get("V")*4);
  const circle=changed.objects.find(o=>o.id==="section")!.geometry;
  assert.ok(circle.kind==="cylinder");
  assert.equal(circle.radius,.3);
  for(const override of [{quantity:"unknown"},{targets:["missing"]},{targets:["area","area"]},{digits:15}]){
    const step={...scene.model!.steps![0],...override};
    assert.throws(()=>validateStudioScene({...scene,model:{...scene.model,steps:[step]}}));
  }
});
