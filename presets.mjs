function unit(id, width, old = 0, weight = 1, lock = false, zone = 0) {
  return { id, width, old, weight, lock, zone }
}
export const demo = {
  universes: 1,
  blocked: [
    [1, 16],
    [185, 192],
    [289, 320],
    [449, 480],
  ],
  fixtures: [
    unit('Front-L', 16, 17, 1, true),
    unit('Wash-A', 32, 65, 3),
    unit('Wash-B', 32),
    unit('Wash-C', 32, 97, 3),
    unit('Beam-1', 32, 177, 2),
    unit('Beam-2', 32, 225, 4),
    unit('Pixel-L', 20),
    unit('Pixel-R', 20, 321, 5),
    unit('Profile', 48, 365, 2),
    unit('Back-R', 24, 425, 1, true),
    unit('House', 12, 481, 1, true),
  ],
}
export const split = {
  universes: 2,
  blocked: [
    [1, 368],
    [497, 532],
    [577, 587],
    [769, 1024],
  ],
  fixtures: [
    unit('Apron', 48, 369, 2, true),
    unit('Key', 32, 417),
    unit('Bar-L', 48),
    unit('Bar-R', 48, 449, 7),
    unit('Fill', 24, 533, 2, false, 2),
    unit('Spot', 36, 622),
    unit('Rear', 64, 700, 3, true),
  ],
}
export const clash = {
  ...demo,
  fixtures: demo.fixtures.map((f) => (f.id === 'Beam-1' ? { ...f, lock: true } : f)),
}
// Widths from the two SlimPAR 56 modes. Layout and weights are illustrative.
export const pars = {
  universes: 1,
  blocked: [
    [43, 48],
    [62, 512],
  ],
  fixtures: [
    unit('Floor-L', 7, 8),
    unit('Floor-C', 7, 15),
    unit('Guest', 7),
    unit('Truss-C', 7, 22, 5),
    unit('Truss-R', 7, 29, 5),
    unit('Side-L', 3, 49, 1, true),
    unit('Side-R', 3, 52, 1, true),
  ],
}
export const cases = { demo, pars, split, clash }
