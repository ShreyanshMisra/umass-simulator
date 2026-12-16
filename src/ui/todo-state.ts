export type TodoId = 'keg-stand' | 'rail-jam' | 'shot-ski' | 'parachute' | 'skate-trick' | 'pizza';

export interface TodoItemDef {
  id: TodoId;
  title: string;
  spot: string;
  targetId: string;
}

export const TODO_ITEMS: readonly TodoItemDef[] = [
  { id: 'keg-stand', title: 'Do a Keg Stand', spot: 'McGuirk Tailgate', targetId: 'mcguirk-tailgate' },
  { id: 'rail-jam', title: 'Hit the UMass Rail Jam', spot: 'Southwest Beach', targetId: 'southwest-rail-jam' },
  { id: 'shot-ski', title: 'Take the 4-Person Shot Ski', spot: 'The Rec Room · Pray St', targetId: 'rec-room' },
  { id: 'parachute', title: 'Parachute off Du Bois 26F', spot: 'Du Bois Overlook', targetId: 'du-bois-overlook' },
  { id: 'skate-trick', title: 'Land a Skateboard Trick', spot: 'UMass Skate Park', targetId: 'umass-skate-park' },
  { id: 'pizza', title: "Grab a Slice at Antonio's", spot: 'Downtown Amherst', targetId: 'antonios' },
];

export class TodoState {
  private readonly done = new Set<TodoId>();
  private readonly validIds = new Set<string>(TODO_ITEMS.map(item => item.id));

  constructor(initialDone: Iterable<TodoId> = []) {
    for (const id of initialDone) {
      if (this.validIds.has(id)) this.done.add(id);
    }
  }

  has(id: TodoId): boolean {
    return this.done.has(id);
  }

  complete(id: TodoId): boolean {
    if (!this.validIds.has(id) || this.done.has(id)) return false;
    this.done.add(id);
    return true;
  }

  get count(): number {
    return this.done.size;
  }

  get total(): number {
    return TODO_ITEMS.length;
  }

  values(): TodoId[] {
    return [...this.done];
  }
}
