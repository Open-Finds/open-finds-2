import { expect, it } from 'vitest';
import { landing, moved } from './useDragOrder';

const tops = [0, 68, 136, 204], heights = [68, 68, 68, 68];
it.each([[0, 0, 0], [0, 30, 0], [0, 40, 1], [0, 110, 2], [0, 204, 3], [3, -30, 3], [3, -40, 2], [3, -204, 0], [1, 40, 2], [1, -40, 0]])('row %i dragged %ipx lands at %i', (index, by, to) => { expect(landing(tops, heights, index, by)).toBe(to); });
it('the rest keep their order', () => { expect(moved(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']); expect(moved(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']); });
