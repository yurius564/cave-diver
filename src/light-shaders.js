/** The programs that make the dark over the cave on the graphics card. All of them work in pixels of the cave, with the
 *  first row on top: a texel is a pixel, and nothing is turned over. */
const LIGHT_SHADERS = {
    // one triangle over everything; what is drawn is set by the viewport and the scissors
    vertex: `#version 300 es
void main() {
    vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
    gl_Position = vec4(corner, 0.0, 1.0);
}`,

    /** For every pixel of rock the way to the nearest pixel of an open place, plus 128; 0 is rock too deep for any light. */
    field: `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTiles;       // for each tile: rock, seen before
uniform ivec2 uCave;            // tiles
out vec4 result;

bool isOpen(ivec2 tile) {
    bool isInside = all(greaterThanEqual(tile, ivec2(0))) && all(lessThan(tile, uCave));
    return isInside && texelFetch(uTiles, tile, 0).r < 0.5;
}

void main() {
    ivec2 pixel = ivec2(gl_FragCoord.xy);
    ivec2 tile = pixel / CELL;
    if(isOpen(tile)) {
        result = vec4(128.0 / 255.0);
        return;
    }
    float nearest = float(DEEP) + 1.0;
    ivec2 way = ivec2(-128);
    for(int y = -REACH; y <= REACH; y++) {
        for(int x = -REACH; x <= REACH; x++) {
            ivec2 other = tile + ivec2(x, y);
            if(!isOpen(other)) continue;
            ivec2 first = other * CELL;
            ivec2 away = clamp(pixel, first, first + CELL - 1) - pixel;
            float far = sqrt(float(away.x * away.x + away.y * away.y));
            if(far >= nearest) continue;
            nearest = far;
            way = away;
        }
    }
    if(nearest > float(DEEP)) way = ivec2(-128);
    result = vec4(vec2(way + 128) / 255.0, 0.0, 0.0);
}`,

    /** What was seen before this visit, in whole tiles. */
    recall: `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uTiles;
out vec4 result;
void main() {
    result = vec4(texelFetch(uTiles, ivec2(gl_FragCoord.xy) / CELL, 0).g);
}`,

    /** The open places without any lamp: dim where somebody was, black elsewhere, bright under the sky. */
    still: `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uField;
uniform sampler2D uMemory;
uniform ivec2 uOrigin;
uniform ivec2 uSize;            // pixels of the cave
uniform int uSurface;           // pixels of sky
uniform float uSeen;
out vec4 result;
void main() {
    ivec2 pixel = ivec2(gl_FragCoord.xy) + uOrigin;
    result = vec4(1.0);
    if(pixel.y < 0) result = vec4(0.0);
    if(any(lessThan(pixel, ivec2(0))) || any(greaterThanEqual(pixel, uSize))) return;
    vec2 way = floor(texelFetch(uField, pixel, 0).rg * 255.0 + 0.5);
    if(way != vec2(128.0)) return;
    if(pixel.y < uSurface) result = vec4(0.0);
    else if(texelFetch(uMemory, pixel, 0).r > 0.5) result = vec4(uSeen);
}`,

    /** One lamp on the open pixels it can see, in rings. Also writes down that they were seen. */
    lamp: `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
uniform sampler2D uField;
uniform usampler2D uRays;       // which ray goes to a pixel around an eye
uniform sampler2D uDepths;      // for each lamp, a row: how far every ray comes
uniform ivec2 uOrigin;
uniform ivec2 uSize;
uniform vec4 uLamp;             // x, y, radius, power
uniform ivec2 uEye;
uniform int uRow;
uniform bool uIsMemory;
uniform float uLevels[LEVELS];
uniform float uSeen;
out vec4 result;
void main() {
    ivec2 pixel = ivec2(gl_FragCoord.xy) + uOrigin;
    if(any(lessThan(pixel, ivec2(0))) || any(greaterThanEqual(pixel, uSize))) discard;
    vec2 way = vec2(pixel) - uLamp.xy;
    float part = dot(way, way) / (uLamp.z * uLamp.z);
    if(part >= 1.0) discard;
    float light = min(1.0, (1.0 - sqrt(floor(part * RINGS) / RINGS)) * uLamp.w);
    if(light <= FAINT) discard;
    vec2 field = floor(texelFetch(uField, pixel, 0).rg * 255.0 + 0.5);
    if(field != vec2(128.0)) discard;
    ivec2 away = pixel - uEye;
    if(max(abs(away.x), abs(away.y)) > WIDEST) discard;
    int ray = int(texelFetch(uRays, away + WIDEST, 0).r);
    if(length(vec2(away)) > texelFetch(uDepths, ivec2(ray, uRow), 0).r + SLACK) discard;
    int level = int((1.0 - light) * float(LEVELS - 1) + 0.4);
    float shade = min(uSeen, uLevels[min(level, LEVELS - 1)]);
    result = vec4(uIsMemory ? 1.0 : shade);
}`,

    /** The dark itself: open places as they are, rock by the nearest open pixel and darker with every band behind it. */
    dark: `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uField;
uniform sampler2D uOpen;        // the shade of the open places, with a margin around the picture
uniform ivec2 uOrigin;
uniform ivec2 uSize;
out vec4 result;
void main() {
    ivec2 place = ivec2(gl_FragCoord.xy);
    ivec2 pixel = place + uOrigin;
    result = vec4(1.0);
    if(pixel.y < 0) result.a = 0.0;
    if(any(lessThan(pixel, ivec2(0))) || any(greaterThanEqual(pixel, uSize))) return;
    vec2 field = floor(texelFetch(uField, pixel, 0).rg * 255.0 + 0.5);
    if(field == vec2(0.0)) return;
    ivec2 way = ivec2(field) - 128;
    float shade = floor(texelFetch(uOpen, place + way + DEEP, 0).r * 255.0 + 0.5);
    float depth = ceil(length(vec2(way)) - 0.001);
    if(depth > FACE) {
        float band = floor((depth - FACE - 1.0) / BAND);
        float bands = ceil((float(DEEP) - FACE) / BAND);
        shade = floor(255.0 - (255.0 - shade) * WALL_LIGHT * (1.0 - band / bands) + 0.5);
    }
    result.a = shade / 255.0;
}`
};
