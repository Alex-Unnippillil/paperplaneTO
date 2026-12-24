// East, north, up in metres. No engine dependencies, shared with the native tests.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>
namespace PTO
{
constexpr double Tau = 6.28318530717958647692;
struct Vec
{
    double x=0, y=0, z=0;
    Vec operator+(Vec b) const { return {x+b.x,y+b.y,z+b.z}; }
    Vec operator-(Vec b) const { return {x-b.x,y-b.y,z-b.z}; }
    Vec operator*(double k) const { return {x*k,y*k,z*k}; }
    double dot(Vec b) const { return x*b.x+y*b.y+z*b.z; }
    Vec cross(Vec b) const { return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x}; }
    double len() const { return std::sqrt(dot(*this)); }
    Vec unit() const { return *this*(1.0/std::max(len(),1e-10)); }
};
inline double clamp(double v,double a,double b) { return std::min(std::max(v,a),b); }
inline double ease(double a,double b,double rate,double dt) { return a+(b-a)*(1.-std::exp(-rate*dt)); }
inline double course(Vec from,Vec to) { return std::atan2(to.x-from.x,to.y-from.y); }
inline double nearest(Vec a,Vec b,Vec p)
{
    const Vec d=b-a;
    return (p-a-d*clamp((p-a).dot(d)/std::max(d.dot(d),1.e-12),0.,1.)).len();
}
struct Flight
{
    Vec pos;
    double yaw=0, bank=0, pitch=0, speed=42, energy=1, elapsed=0;
    bool powered=false;
    Vec nose() const { return {std::sin(yaw)*std::cos(pitch),std::cos(yaw)*std::cos(pitch),std::sin(pitch)}; }
    // Fixed short substeps preserve turning radius and collision sampling at uneven frame rates.
    void step(double dt,double turn,double lift,bool boost)
    {
        powered=boost && energy>0.002;
        energy=clamp(energy+(powered?-.235:(boost?0.:.095))*dt,0.,1.);
        bank=ease(bank,clamp(turn,-1.,1.)*1.13,4.5,dt);
        const double sink=.026+.043*std::abs(bank)+std::max(0.,23.-speed)*.043;
        pitch=ease(pitch,clamp(lift,-1.,1.)*.74-sink,3.7,dt);
        // Wind-assisted arcade glider, with energy recovery on descents and stalls when climbing too hard.
        speed=clamp(speed+dt*((powered?39.:0.)+.47*(42.-speed)-16.*std::sin(pitch)-2.2*std::abs(bank)),14.,88.);
        yaw+=std::sin(bank)*dt*1.53*std::sqrt(42./speed);
        pos=pos+nose()*(speed*dt);
        pos.z=std::min(pos.z,1250.);
        elapsed+=dt;
    }
};
// Units are metres. Static Nanite meshes own the visible world. The smaller
// independent physics ring never requests render arrays in a baked build.
struct Range
{
    static constexpr double warm=3500., prefetch=7900., keep=9700., lead=1250.;
    static constexpr double physicsWarm=2210., physicsLoad=2850., physicsKeep=3600.;
    static constexpr int cells=11;
    static bool within(double distanceSq,double radius){return distanceSq<radius*radius;}
    static bool wants(double currentSq,double forwardSq)
    {
        return within(currentSq,prefetch) || within(forwardSq,prefetch);
    }
};
static_assert(Range::prefetch+Range::lead<Range::keep);
static_assert(Range::keep/1000.+.5<Range::cells);
inline Vec rightWing(const Flight& f)
{
    const Vec right{std::cos(f.yaw),-std::sin(f.yaw),0};
    const Vec up=right.cross(f.nose());
    return right*std::cos(f.bank)-up*std::sin(f.bank);
}
// Sweep the nose, body and outer folds every simulation step. Probe in
// model coordinates, including bank rotation, so near misses still count.
template<class Query> bool intersectsPlane(const Flight& f,Query&& blocked)
{
    const Vec forward=f.nose(),right=rightWing(f),up=right.cross(forward);
    return blocked(f.pos) || blocked(f.pos+forward*2.) ||
        blocked(f.pos-forward*1.1-up*.33) ||
        blocked(f.pos-forward*1.35+right*1.68+up*.19) ||
        blocked(f.pos-forward*1.35-right*1.68+up*.19);
}
// Distance-limited linear sampling of the final smoothed boom. Obstructions
// retract the view immediately. Extension uses the normal chase damping.
template<class Query> Vec safeCamera(Vec start,Vec proposed,Query&& blocked)
{
    const Vec d=proposed-start;
    const double length=d.len();
    const int steps=int(clamp(std::ceil(length/.19),1.,160.));
    for (int i=1;i<=steps;++i)
    {
        const double t=double(i)/steps;
        const Vec p=start+d*t;
        if (blocked(p) || blocked(p-Vec{0,0,.18}) || blocked(p+Vec{.14,0,0}) ||
            blocked(p-Vec{.14,0,0}) || blocked(p+Vec{0,.14,0}) || blocked(p-Vec{0,.14,0}))
            return start+d*std::max(0.,t-.30/std::max(length,1.e-6));
    }
    return proposed;
}
struct Reader
{
    const uint8_t* data;
    size_t left;
    bool ok=true;
    template<typename T> T read()
    {
        T t{};
        if (sizeof(T)>left) { ok=false; return t; }
        std::memcpy(&t,data,sizeof(T)); data+=sizeof(T); left-=sizeof(T); return t;
    }
};
struct Record
{
    int32_t x,y,offset,compressed,raw;
};
inline bool readIndex(Reader r,std::vector<Record>& rows)
{
    const size_t size=r.left;
    if (r.read<uint32_t>()!=0x314f5450u) return false;
    const auto n=r.read<int32_t>();
    if (n<=0 || n>100000 || r.left<size_t(n)*20) return false;
    rows.clear();
    for (int i=0;i<n;++i)
    {
        Record v{r.read<int32_t>(),r.read<int32_t>(),r.read<int32_t>(),r.read<int32_t>(),r.read<int32_t>()};
        if (!r.ok || v.offset<8+n*20 || v.compressed<=0 || v.raw<4 || v.raw>128*1024*1024 ||
            size_t(v.offset)+size_t(v.compressed)>size || v.x<-500 || v.x>500 || v.y<-500 || v.y>500) return false;
        rows.push_back(v);
    }
    return true;
}
struct Terrain
{
    int32_t x0=0,y0=0,step=1,nx=0,ny=0;
    std::vector<int16_t> cm;
    bool load(Reader r)
    {
        x0=r.read<int32_t>(); y0=r.read<int32_t>(); step=r.read<int32_t>(); nx=r.read<int32_t>(); ny=r.read<int32_t>();
        if (!r.ok || step<1 || nx<2 || ny<2 || nx>50000 || ny>50000 || size_t(nx)*ny*2!=r.left) return false;
        cm.resize(size_t(nx)*ny); std::memcpy(cm.data(),r.data,r.left);
        return true;
    }
    double z(Vec p) const
    {
        if (cm.empty()) return 0.;
        const double u=clamp((p.x-x0)/step,0.,nx-1.),v=clamp((p.y-y0)/step,0.,ny-1.);
        const int a=std::min(int(u),nx-2),b=std::min(int(v),ny-2);
        const size_t i=size_t(b)*nx+a;
        // Match the ground mesh's southwest-to-northeast diagonal.
        const double dx=u-a,dy=v-b;
        if (dx>dy) return .01*((1.-dx)*cm[i]+(dx-dy)*cm[i+1]+dy*cm[i+nx+1]);
        return .01*((1.-dy)*cm[i]+(dy-dx)*cm[i+nx]+dx*cm[i+nx+1]);
    }
};
struct Solid
{
    double xmin=1e12,ymin=1e12,xmax=-1e12,ymax=-1e12,top=0.;
    std::vector<Vec> ring;
    void bounds()
    {
        for (Vec p:ring)
        {
            xmin=std::min(xmin,p.x); ymin=std::min(ymin,p.y);
            xmax=std::max(xmax,p.x); ymax=std::max(ymax,p.y);
        }
    }
    bool contains(Vec p) const
    {
        if (p.z>top || p.x<xmin || p.x>xmax || p.y<ymin || p.y>ymax || ring.empty()) return false;
        bool inside=false;
        Vec prev=ring.back();
        for (Vec q:ring)
        {
            if ((q.y>p.y)!=(prev.y>p.y) && p.x < (prev.x-q.x)*(p.y-q.y)/(prev.y-q.y)+q.x) inside=!inside;
            prev=q;
        }
        return inside;
    }
};
struct Course
{
    Vec start, dome{-196,-123,0};
    std::vector<Vec> gates;
    double radius=60.;
    std::array<double,4> aerial{-2600,-2000,3600,3000},regional{-22000,-8000,23000,25000};
    std::array<double,4> detail{};
    std::vector<std::array<Vec,3>> hall;
    bool landmarkHit(Vec p,const Terrain& ground) const
    {
        if (p.x>150 && p.x<305 && p.y>1155 && p.y<1295 && p.z<118)
        {
            // Project the curved City Hall roofs downward onto the terrain.
            for (const auto& t:hall)
            {
                const Vec a=t[1]-t[0],b=t[2]-t[0],q=p-t[0];
                const double det=a.cross(b).z;
                if (std::abs(det)<.001) continue;
                const double u=q.cross(b).z/det,v=a.cross(q).z/det;
                if (u>=0. && v>=0. && u+v<=1. && q.z<=u*a.z+v*b.z) return true;
            }
        }
        const double ht=p.z-ground.z({});
        const double rad=(ht>=324 && ht<366)?22.:(ht>=440 && ht<452)?9.:ht<345?std::max(7.,26.-ht*.056):ht<448?4.:1.3;
        if (ht<553.33 && p.x*p.x+p.y*p.y<rad*rad) return true;
        const Vec d=p-dome;
        const double ellipse=d.x*d.x/(125.*125.)+d.y*d.y/(116.*116.);
        return ellipse<=1. && p.z<ground.z(dome)+42.+33.*std::sqrt(1.-ellipse);
    }
};
}
