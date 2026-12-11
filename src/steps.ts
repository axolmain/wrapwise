// Written folding instructions for one piece.

import { fmt } from './format';
import type { Unit, WrapOption } from './wrap';

/** Every step, starting with cutting the piece out. Step N here is step N of the 3D animation. */
export function foldSteps(o: WrapOption, unit: Unit): string[] {
  const size = `${fmt(o.around, unit, true).replace(/ (cm|in)$/, '')} × ${fmt(o.along, unit, true)}`;
  const cut = `Cut out a ${size} piece, following the red lines in the cut plan. Make long cuts straight across the paper first.`;
  return [cut, ...shapeSteps(o, unit)];
}

function shapeSteps(o: WrapOption, unit: Unit): string[] {
  const f = (v: number) => fmt(v, unit);
  const tuck = unit === 'cm' ? '1 cm' : '⅜ in';
  const l = o.layout;
  switch (l.kind) {
    case 'box': {
      const lap = 2 * o.endFlap - l.b;
      return [
        `Lay the piece pattern side down, with the ${fmt(o.around, unit, true)} side running left to right.`,
        `Turn the box upside down and set it in the middle of the paper: its ${f(l.a)} × ${f(l.c)} face goes down, with the ${f(l.c)} sides running top to bottom.`,
        `Bring the left edge up over the box and tape it to the middle of the face that is now on top (the bottom of the box).`,
        `Fold the last ${tuck} of the right edge under for a clean line, pull it over snugly so it overlaps the left edge, and tape the seam.`,
        `At one end, push the two side flaps in against the end of the box. The top and bottom flaps fold into points.`,
        `Fold the top flap down and crease it along the box edge. Fold the bottom flap up over it (the two overlap by about ${f(lap)}) and tape.`,
        `Do the same at the other end, then turn the box right side up.`,
      ];
    }
    case 'cylinder':
      return [
        `Lay the piece pattern side down, with the ${fmt(o.around, unit, true)} side running left to right.`,
        `Lay the gift on its side across the middle, so ${f(o.endFlap)} of paper sticks out past each end.`,
        `Roll the paper around it, fold the last ${tuck} of the edge under, and tape the seam.`,
        `At one end, fold a small section of the overhang in toward the centre. Keep folding the next section in on top of it, all the way round, so the folds fan out like pleats.`,
        `Tape or put a sticker over the centre where the pleats meet. Repeat at the other end.`,
        `Tip: tissue or thin paper pleats more neatly than thick foil paper.`,
      ];
    case 'bottle':
      return [
        `Lay the piece pattern side down, with the ${fmt(o.around, unit, true)} side running left to right.`,
        `Lay the bottle on its side across the middle, with its base ${f(l.base)} from the near edge. The longer end of paper goes past the neck.`,
        `Roll the paper around it, fold the last ${tuck} of the edge under, and tape the seam.`,
        `At the base, fold a small section of the overhang in toward the centre. Keep folding the next section in on top of it, all the way round, and tape where the pleats meet.`,
        `Stand the bottle up. Squeeze the paper in around the neck, bunching it evenly all the way round.`,
        `Hold the bunched paper tight, tie ribbon around the neck, and fluff out the paper above it.`,
      ];
    case 'ball':
      return [
        `Lay the square pattern side down and set the ball in the middle.`,
        `Lift the middle of each edge up to the top of the ball, then bring the corners up between them.`,
        `Gather the paper above the ball, pinching the folds so they wrap evenly around it.`,
        `Twist the gathered paper once and tie it with ribbon. Fan out the top.`,
        `Tip: tissue paper or fabric works far better than stiff wrapping paper for round gifts.`,
      ];
  }
}
