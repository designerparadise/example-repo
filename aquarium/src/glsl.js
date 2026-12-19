// Shared GLSL chunks. Units: centimetres. Tank interior x:[-60,60] z:[-25,25] y:[0,55], waterline y=50.
export const COMMON = /* glsl */`
uniform float uTime; uniform vec3 uCamPos; uniform mat4 uMirror;
uniform vec3 uLampCol; uniform vec3 uAmbCol; uniform vec3 uRoomCol; uniform float uCausI; uniform float uGlow; uniform float uLampOn;
uniform sampler2D tCaus; uniform sampler2D tShadow; uniform sampler2D tSim;
varying vec3 vW;
#define WL 50.0
#define PI 3.14159265
#define FINISH(wp) vW=(wp); gl_Position=projectionMatrix*viewMatrix*uMirror*vec4((wp),1.0);
float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float hash13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 hash33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p=p*2.03+7.1;a*=.5;}return s;}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<3;i++){s+=a*vnoise(p);p=p*2.03+7.1;a*=.5;}return s;}
vec2 worley(vec2 p){vec2 i=floor(p),f=fract(p);float d1=9.,d2=9.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 o=vec2(hash12(i+g),hash12(i+g+17.3));float d=length(g+o-f);
  if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}return vec2(d1,d2);}
#ifdef FRAG
vec3 perturbN(vec3 N,vec3 p,float h,float s){vec3 dpx=dFdx(p),dpy=dFdy(p);float dhx=dFdx(h),dhy=dFdy(h);
 vec3 r1=cross(dpy,N),r2=cross(N,dpx);float det=dot(dpx,r1);vec3 g=sign(det)*(dhx*r1+dhy*r2);vec3 r=abs(det)*N-s*g; return dot(r,r)>1e-24?normalize(r):N;}
#endif
// ---- lamp (line light) ----
vec3 lampQ(vec3 p){return vec3(p.x*.6,72.,0.);}
vec3 waterLightDir(vec3 p){vec3 s=vec3(p.x,WL,p.z);vec3 ld=normalize(lampQ(s)-s);
 vec3 r=refract(-ld,vec3(0,1,0),1./1.333);return -r;}
float shadowAt(vec3 p){
 vec2 uv=(p.xz+vec2(62.,27.))/vec2(124.,54.);
 float s=0.;
 const vec2 K[8]=vec2[8](vec2(-.7,.1),vec2(.2,-.8),vec2(.8,.4),vec2(-.3,.75),vec2(.45,-.2),vec2(-.85,-.5),vec2(.05,.2),vec2(.6,.85));
 for(int i=0;i<8;i++){float y=texture2D(tShadow,uv+K[i]*vec2(.0032,.0064)).r;s+=smoothstep(-.1,.7,y-p.y-0.5)*0.+ (y>p.y+0.5?1.:0.);}
 return 1.-s/8.;}
vec3 causticsAt(vec3 p,vec3 L,float lodB){
 float Yr=9.;vec2 xz=p.xz-L.xz/L.y*(p.y-Yr);
 vec2 uv=(xz+vec2(60.,25.))/vec2(120.,50.);
 float lod=clamp(abs(p.y-Yr)*.1+lodB,0.,5.);
 return textureLod(tCaus,uv,lod).rgb;}
vec3 waterAtten(float d,float ly){return exp(-vec3(.014,.0042,.0065)*d/max(ly,.3));}
struct Mt{vec3 alb;float rough;float spec;float trans;vec3 emis;float ao;};
vec3 shadeWater(Mt m,vec3 N,vec3 p){
 vec3 V=normalize(uCamPos-p);vec3 L=waterLightDir(p);
 float dep=max(WL-p.y,0.);vec3 att=waterAtten(dep,L.y);
 float sh=shadowAt(p+N*.3);
 vec3 caus=causticsAt(p,L,m.rough*1.5);
 vec3 light=uLampCol*att*sh*mix(vec3(1.),caus,uCausI);
 float ndl=dot(N,L);
 float dif=max(ndl,0.);
 vec3 col=m.alb*light*(dif+m.trans*max(-ndl,0.)*.9);
 vec3 amb=uAmbCol*(.45+.55*N.y)*exp(-dep*.012)*m.ao;
 col+=m.alb*amb;
 vec3 H=normalize(L+V);float a=max(m.rough*m.rough,.002);float nh=max(dot(N,H),0.);
 float d=a*a/(PI*pow(nh*nh*(a*a-1.)+1.,2.));
 float fr=.04+.96*pow(1.-max(dot(N,V),0.),5.);
 col+=light*d*fr*m.spec*max(ndl,0.)*.25;
 col+=m.emis;
 return col;}
vec3 waterFog(vec3 col,vec3 p){
 vec3 o=uCamPos,d=p-o;vec3 inv=1./(d+vec3(1e-5));
 vec3 bmin=vec3(-60.,-5.,-25.),bmax=vec3(60.,WL,25.);
 vec3 t0=(bmin-o)*inv,t1=(bmax-o)*inv;vec3 tn=min(t0,t1),tf=max(t0,t1);
 float a=max(max(max(tn.x,tn.y),tn.z),0.),b=min(min(min(tf.x,tf.y),tf.z),1.);
 float len=max(b-a,0.)*length(d);
 vec3 T=exp(-vec3(.0065,.0022,.0032)*len);
 float th=exp(-.0035*len);
 vec3 haze=uAmbCol*vec3(.35,.8,.75)*.55+uLampCol*vec3(.02,.05,.045);
 return col*T+haze*(1.-th);}
vec3 roomEnv(vec3 p,vec3 R){
 vec3 c=uRoomCol*.35*(.6+.4*R.y);
 if(R.y>.01){float t=(72.-p.y)/R.y;vec3 h=p+R*t;
  float lx=smoothstep(52.,48.,abs(h.x)),lz=smoothstep(3.4,1.2,abs(h.z));
  c+=uLampCol*uLampOn*9.*lx*lz;
  c+=uLampCol*uLampOn*.5*smoothstep(60.,0.,abs(h.x))*smoothstep(40.,0.,abs(h.z))*.4;}
 if(R.z<-.01){float t=(-42.-p.z)/R.z;vec3 h=p+R*t;c+=uRoomCol*uLampOn*.8*exp(-length(h.xy-vec2(0.,50.))*.02)*(.3+.7*smoothstep(-20.,90.,h.y));}
 return c;}
`;
export const SHADOW_FRAG = /* glsl */`void main(){ gl_FragColor=vec4(vW.y,0.,0.,1.); }`;
export const FS_VERT = /* glsl */`varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
