// GLSL shared by the flesh and the eye: noise, and the dark room the wet surfaces reflect (a soft warm window and a cold fill)
export const NOISE = /* glsl */ `
float hash31(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.0; a*=0.5; } return s; }
vec3 envColor(vec3 R){
  float up = R.y*0.5+0.5;
  vec3 c = mix(vec3(0.015,0.02,0.03), vec3(0.10,0.07,0.06), up);
  c += smoothstep(0.92,0.99,dot(R,normalize(vec3(0.5,0.7,0.4)))) * vec3(1.6,1.3,1.0);
  c += smoothstep(0.6,0.95,dot(R,normalize(vec3(-0.6,0.3,-0.5)))) * vec3(0.12,0.2,0.22);
  return c;
}`;
