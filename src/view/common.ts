export const f = (x: number) => (Number.isInteger(x) ? x + '.0' : String(x));

/** Stereographic view: straight horizon, no stretching at the edges. Shared by every pass. */
export const CAMERA = `
uniform vec2 uSize;      // pixels
uniform vec2 uCentre;    // pixel that looks straight ahead, from the bottom left
uniform float uScale;    // pixels for each unit of tan(angle / 2)
uniform mat3 uView;      // columns: right, up, forward
uniform vec3 uUp;        // from the Earth's centre to the camera, unit length
uniform float uAlt;      // height of the camera above the ground, Earth radii
`;
