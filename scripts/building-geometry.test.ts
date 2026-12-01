import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingGeometry } from '../src/world/buildings';

test('flat roof preserves courtyard area and foundations reach downhill ground',()=>{
  const geometry=buildingGeometry({id:'court',archetype:'academic_brutalist',height:15,roof:'flat',
    polygon:[[[0,0],[20,0],[20,20],[0,20]],[[5,5],[5,15],[15,15],[15,5]]]},x=>x/4);
  const p=geometry.getAttribute('position'), row=geometry.getAttribute('atlasRow');
  let roofArea=0, bottom=Infinity;
  for(let i=0;i<p.count;i+=3){
    bottom=Math.min(bottom,p.getY(i));
    if(row.getX(i)!==6) continue;
    const area=((p.getZ(i+1)-p.getZ(i))*(p.getX(i+2)-p.getX(i))-
      (p.getX(i+1)-p.getX(i))*(p.getZ(i+2)-p.getZ(i)))/2;
    assert.ok(area>0); roofArea+=area;
    assert.equal(p.getY(i),17.5);
  }
  assert.equal(roofArea,300);assert.ok(bottom<0);geometry.dispose();
});
