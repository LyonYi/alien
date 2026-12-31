import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, decode, importProfile, serialize } from '../src/profile'
import type { Profile } from '../src/profile'

test('profile export round trips every setting and unlock',()=>{
  const p:Profile={...defaults,best:912_345,kills:528,runs:21,bosses:3,bestCombo:44,
    unlocked:4,ship:3,music:14,fx:92,mute:true,shake:false,flash:false,quality:1}
  assert.deepEqual(importProfile(serialize(p)),p)
})

test('profile import rejects corrupt, unknown, incomplete, and out-of-range files',()=>{
  for(const input of ['{',JSON.stringify({game:'another',version:1,profile:defaults}),
    JSON.stringify({game:'orbital-defense',version:9,profile:defaults}),
    JSON.stringify({game:'orbital-defense',version:1,profile:{...defaults,best:undefined}}),
    JSON.stringify({game:'orbital-defense',version:1,profile:{...defaults,quality:7}})]){
    assert.throws(()=>importProfile(input))
  }
})

test('browser save decoding recovers safely from missing or malformed storage',()=>{
  assert.deepEqual(decode(null),defaults)
  assert.deepEqual(decode('{broken'),defaults)
  assert.equal(decode(JSON.stringify({...defaults,unlocked:99,quality:99})).unlocked,4)
})

test('version 2 saves migrate the new analysis research field',()=>{
  const {analysis,...legacy}=defaults
  assert.equal(analysis,0)
  const migrated=importProfile(JSON.stringify({game:'orbital-defense',version:2,profile:legacy}))
  assert.equal(migrated.analysis,0)
  assert.equal(migrated.best,defaults.best)
})

test('version 3 saves gain optics, salvo, reserve and wing research at level zero',()=>{
  const {optics,salvo,reserve,wing,...legacy}=defaults
  assert.equal(optics+salvo+reserve+wing,0)
  const migrated=importProfile(JSON.stringify({game:'orbital-defense',version:3,profile:legacy}))
  assert.equal(migrated.optics,0)
  assert.equal(migrated.salvo,0)
  assert.equal(migrated.reserve,0)
  assert.equal(migrated.wing,0)
  assert.equal(migrated.arsenal,legacy.arsenal)
  assert.equal(JSON.parse(serialize(migrated)).version,4)
})
