import test from 'node:test'
import assert from 'node:assert/strict'
import { bossForm, makeBoss, makeEnemy } from '../src/rendering/models'

const weight=(group:ReturnType<typeof makeBoss>)=>{
  let vertices=0
  for(const child of group.children){
    const geometry=(child as {geometry?:{attributes?:{position?:{count:number}}}}).geometry
    vertices+=geometry?.attributes?.position?.count??0
  }
  return vertices
}

test('each boss builds three progressively heavier forms',()=>{
  for(let sector=0;sector<3;sector++){
    const forms=[1,2,3].map(form=>makeBoss(sector,form))
    assert.deepEqual(forms.map(form=>form.userData.form),[1,2,3])
    assert.ok(weight(forms[1])>weight(forms[0]),`${sector}: form II must add armor and reactors`)
    assert.ok(weight(forms[2])>weight(forms[1]),`${sector}: berserk form must add blades and crown`)
    assert.equal(new Set(forms.map(weight)).size,3)
    assert.equal(makeEnemy('boss',sector,3).userData.form,3)
  }
  assert.deepEqual([bossForm(1,3),bossForm(2,3),bossForm(3,3)],[1,2,3])
  assert.deepEqual([bossForm(1,2),bossForm(2,2)],[1,3])
})
