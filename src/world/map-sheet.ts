export type Sheet = 'campus' | 'downtown';
// The downtown approach begins just north of the Triangle Street rotary.
export function sheetAt(x: number, z: number): Sheet {
  return x > 0 && z >= 750 ? 'downtown' : 'campus';
}
