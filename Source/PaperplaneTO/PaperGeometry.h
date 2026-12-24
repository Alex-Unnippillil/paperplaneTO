#pragma once
#include "PaperCore.h"
#include <map>
namespace PTO
{
enum Surface { Plain=0,Glass=1,Brick=2,Roof=3,Land=4,Park=5,Lake=6,Road=7,Highway=8,Track=9,Runway=10,Light=11,Paper=12,Dock=13,Foliage=14,Shore=15 };
struct Vertex
{
    Vec p,normal;
    double u,v;
    uint32_t tint;
    Surface surface;
    double seed;
};
struct Mesh
{
    std::vector<Vertex> verts;
    std::vector<int32_t> index;
    int32_t point(Vec p,Vec norm,uint32_t rgb,Surface s,double u=0.,double v=0.,double seed=0.)
    {
        verts.push_back({p,norm,u,v,rgb,s,seed}); return int32_t(verts.size()-1);
    }
    void tri(int32_t a,int32_t b,int32_t c)
    {
        index.push_back(a); index.push_back(b); index.push_back(c);
    }
    void face(Vec a,Vec b,Vec c,uint32_t color,Surface s=Plain)
    {
        const Vec n=(b-a).cross(c-a).unit();
        const int32_t i=point(a,n,color,s); point(b,n,color,s,1); point(c,n,color,s,0,1);
        tri(i,i+1,i+2);
    }
    void panel(Vec a,Vec b,Vec c,Vec d,uint32_t color,Surface s=Plain,double u=1.,double v=1.,double seed=0.)
    {
        const Vec n=(b-a).cross(d-a).unit();
        const int32_t i=point(a,n,color,s,0,0,seed);
        point(b,n,color,s,u,0,seed); point(c,n,color,s,u,v,seed); point(d,n,color,s,0,v,seed);
        tri(i,i+1,i+2); tri(i,i+2,i+3);
    }
    void append(const Mesh& layer)
    {
        const int32_t first=int32_t(verts.size());
        verts.insert(verts.end(),layer.verts.begin(),layer.verts.end());
        index.reserve(index.size()+layer.index.size());
        for (auto j:layer.index) index.push_back(first+j);
    }
    void frustum(Vec origin,double za,double zb,double r1,double r2,uint32_t color,Surface s=Plain,int slices=64,double sy=1.)
    {
        for (int i=0;i<slices;++i)
        {
            const double a=Tau*i/slices,b=Tau*(i+1)/slices;
            auto p=[&](double t,double r,double z){return origin+Vec{r*std::cos(t),sy*r*std::sin(t),z};};
            panel(p(a,r1,za),p(b,r1,za),p(b,r2,zb),p(a,r2,zb),color,s,Tau*r1/slices,zb-za,.8);
        }
    }
};
// Always-resident 128 m backdrop. Each coarse vertex is lowered below the
// minimum of the underlying fine samples that share its triangles. It stays
// behind the detailed mesh during streaming and uses identical aerial UVs.
inline Mesh horizon(const Terrain& ground)
{
    Mesh out;
    constexpr int stride=4;
    const int columns=(ground.nx-1)/stride+1, rows=(ground.ny-1)/stride+1;
    if (ground.cm.empty() || columns<2 || rows<2) return out;
    out.verts.reserve(size_t(columns)*rows);
    out.index.reserve(size_t(columns-1)*(rows-1)*6);
    for (int j=0;j<rows;++j) for (int i=0;i<columns;++i)
    {
        const int x=i*stride,y=j*stride;
        int16_t low=ground.cm[size_t(y)*ground.nx+x];
        for (int b=std::max(0,y-stride);b<=std::min(ground.ny-1,y+stride);++b)
            for (int a=std::max(0,x-stride);a<=std::min(ground.nx-1,x+stride);++a)
                low=std::min(low,ground.cm[size_t(b)*ground.nx+a]);
        // Areas at lake level submerge beneath the permanent water plane.
        const Vec p{double(ground.x0)+double(x)*ground.step,double(ground.y0)+double(y)*ground.step,
                    low<45?-1.2:std::max(-.21,low*.01-1.8)};
        const int32_t d=out.point(p,{0.,0.,1.},0x999283,Land,p.x,p.y);
        if (i==0 || j==0) continue;
        const int32_t a=d-columns-1,b=a+1,c=d-1;
        if (std::max({out.verts[a].p.z,out.verts[b].p.z,out.verts[c].p.z,p.z})<-.4) continue;
        out.tri(a,b,d); out.tri(a,d,c);
    }
    return out;
}
struct Tile
{
    Mesh terrain,buildings;
    std::vector<Solid> solids;
    // 16 x 16 bins per square kilometre. Clamp into the boundary bin for
    // footprints straddling a seam, including the part owned by the next tile.
    Vec origin;
    std::array<std::vector<int32_t>,256> bins;
    static int bin(double d) {return int(clamp(d*.016,0.,15.));}
    bool contains(Vec p) const
    {
        const auto& candidates=bins[bin(p.y-origin.y)*16+bin(p.x-origin.x)];
        for (int32_t i:candidates) if (solids[i].contains(p)) return true;
        return false;
    }
    bool decode(Reader r,const Record& rec,const Terrain& heights,bool draw=true)
    {
        origin={rec.x*1000.,rec.y*1000.,0.};
        const auto count=r.read<uint32_t>();
        if (!r.ok || count>r.left/7) return false;
        std::vector<Vec> path;
        for (uint32_t i=0;i<count;++i)
        {
            const auto kind=r.read<uint8_t>();
            const double value=r.read<uint16_t>()*.1;
            const auto n=r.read<uint16_t>(),t=r.read<uint16_t>();
            if (!r.ok || kind==0 || kind>8 || n<2 || size_t(n)*4+size_t(t)*6>r.left) return false;
            path.resize(n);
            Vec center;
            for (auto& v:path)
            {
                v={rec.x*1000.+r.read<int16_t>()*.1,rec.y*1000.+r.read<int16_t>()*.1,0};
                center=center+v;
            }
            const uint32_t seed=(i+1)*2654435761u+uint32_t(rec.x)*7867u+uint32_t(rec.y)*9973u;
            const bool high=value>35.;
            const bool building=kind==1;
            if (!draw && !building)
            {
                r.data+=size_t(t)*6; r.left-=size_t(t)*6;
                continue;
            }
            double top=0.;
            if (building)
            {
                Solid hit; hit.ring=path; hit.bounds();
                center={(hit.xmin+hit.xmax)*.5,(hit.ymin+hit.ymax)*.5,0.};
                double low=heights.z(center),highPoint=low;
                top=low+value;
                for (const Vec p:path)
                {
                    const double z=heights.z(p);
                    low=std::min(low,z); highPoint=std::max(highPoint,z);
                }
                top=std::max(top,highPoint+.5);
                const double base=low-1.;
                hit.top=top;
                for (int y=bin(hit.ymin-origin.y);y<=bin(hit.ymax-origin.y);++y)
                    for (int x=bin(hit.xmin-origin.x);x<=bin(hit.xmax-origin.x);++x)
                        bins[y*16+x].push_back(int32_t(solids.size()));
                solids.push_back(std::move(hit));
                if (draw)
                {
                    static constexpr uint32_t tones[]={0x8faab2,0x849ca8,0xc1cbc8,0x8da7ac,0xa3b9bd,0x596977,0xa26951,0xb5aa95,0xaf9a84,0xb38568,0xab978b,0x8d786b};
                    const uint32_t rgb=tones[(high?0:6)+(seed%6)];
                    // Distinct normals for the wall quads preserve sharp block corners.
                    double winding=0.;
                    for (int j=0;j<n;++j) winding+=(path[j]-center).cross(path[(j+1)%n]-center).z;
                    for (int j=0;j<n;++j)
                    {
                        Vec a=path[j],b=path[(j+1)%n];
                        if (winding<0) std::swap(a,b);
                        const double width=(a-b).len();
                        if (width<.01) continue;
                        Vec up{0,0,top};
                        const Vec bottom{0,0,base};
                        buildings.panel(a+bottom,b+bottom,b+up,a+up,rgb,high?Glass:Brick,width,top-base,double(seed%101)/101.);
                    }
                }
            }
            if (kind<=4 && draw)
            {
                Mesh& mesh=building?buildings:terrain;
                const int32_t ix=int32_t(mesh.verts.size());
                const Surface surf=building?Roof:kind==2?Land:kind==3?Lake:Park;
                const uint32_t color=building?(high?0x9fa6a5:0x777471):kind==2?0x999283:kind==3?0x235064:0x678154;
                for (auto v:path)
                {
                    v.z=building?top:heights.z(v)+(kind==3?.12:kind==4?.055:0.);
                    Vec normal{0,0,1};
                    if (surf==Land || surf==Park)
                    {
                        const Vec ex{8,0,0},ey{0,8,0};
                        normal=Vec{heights.z(v-ex)-heights.z(v+ex),heights.z(v-ey)-heights.z(v+ey),16.}.unit();
                    }
                    mesh.point(v,normal,color,surf,v.x,v.y);
                }
                for (int j=0;j<t;++j)
                {
                    const auto a=r.read<uint16_t>(),b=r.read<uint16_t>(),c=r.read<uint16_t>();
                    if (a>=n || b>=n || c>=n) return false;
                    mesh.tri(ix+a,ix+b,ix+c);
                }
                if (surf==Land)
                {
                    // Close cut shoreline faces below the water surface. Interior
                    // grid edges already have neighbours at the same elevation.
                    for (int j=0;j<n;++j)
                    {
                        const auto a=mesh.verts[ix+j].p,b=mesh.verts[ix+(j+1)%n].p;
                        if (std::min(a.z,b.z)>85.) continue;
                        if ((a.x==b.x && std::abs(std::remainder(a.x,heights.step))<.01) ||
                            (a.y==b.y && std::abs(std::remainder(a.y,heights.step))<.01)) continue;
                        const double span=std::hypot(a.x-b.x,a.y-b.y);
                        if (span<.01) continue;
                        mesh.panel({a.x,a.y,-.82},{b.x,b.y,-.82},b,a,0x8d806c,Shore,span,std::max(a.z,b.z)+.82);
                    }
                }
            }
            else
            {
                r.data+=size_t(t)*6; r.left-=size_t(t)*6;
                if (building) continue;
                double along=0.;
                for (int j=1;j<n;++j)
                {
                    Vec a=path[j-1],b=path[j];
                    const Vec d=b-a;
                    const double lineLen=d.len();
                    if (lineLen<.01 || value<=.01) continue;
                    const Vec right=Vec{d.y,-d.x,0}*(.5*value/lineLen);
                    const bool deck=kind==5 && value<=3.5;
                    const double lift=kind==6?.4:kind==7?.26:kind==8?.36:.18;
                    auto ground=[&](Vec v){v.z=deck?.35:heights.z(v)+lift;return v;};
                    const Surface surface=deck?Dock:kind==5?Road:kind==6?Highway:kind==7?Track:Runway;
                    // Airport paint comes from the georegistered photograph.
                    if (surface==Runway)
                    {
                        const int32_t vi=int32_t(terrain.verts.size());
                        for (const Vec v:{a-right,a+right,b+right,b-right})
                            terrain.point(ground(v),{0,0,1},0x797978,surface,v.x,v.y);
                        terrain.tri(vi,vi+1,vi+2); terrain.tri(vi,vi+2,vi+3);
                        continue;
                    }
                    const int32_t vi=int32_t(terrain.verts.size());
                    const uint32_t color=kind==7?0x574a41:kind==8?0x64686b:0x54595c;
                    terrain.point(ground(a-right),{0,0,1},color,surface,0,along);
                    terrain.point(ground(a+right),{0,0,1},color,surface,1,along);
                    along+=lineLen;
                    terrain.point(ground(b+right),{0,0,1},color,surface,1,along);
                    terrain.point(ground(b-right),{0,0,1},color,surface,0,along);
                    terrain.tri(vi,vi+1,vi+2); terrain.tri(vi,vi+2,vi+3);
                    if (deck)
                    {
                        for (int k=0;k<4;++k)
                        {
                            const auto u=terrain.verts[vi+k].p,v=terrain.verts[vi+(k+1)%4].p;
                            terrain.panel({u.x,u.y,-.48},{v.x,v.y,-.48},v,u,0x5b4836,Plain);
                        }
                    }
                }
            }
        }
        return r.ok && !r.left;
    }
};
// A single tree geometry pass during the editor bake, no per-tree actors.
// The source points represent sampled canopy areas, not identified species.
using Canopy=std::map<std::pair<int,int>,std::vector<Vec>>;
inline bool readCanopy(Reader r,Canopy& cells)
{
    if (!r.left || r.left%8 || r.left>8000000) return false;
    cells.clear();
    while (r.left)
    {
        const double x=r.read<int32_t>()*.1,y=r.read<int32_t>()*.1;
        if (std::abs(x)>26000. || std::abs(y)>27000.) return false;
        cells[{int(std::floor(x/1000.)),int(std::floor(y/1000.))}].push_back({x,y,0});
    }
    return r.ok;
}
inline void addCanopy(Mesh& m,const Terrain& terrain,const std::vector<Vec>& sites)
{
    static constexpr uint32_t colours[]={0x4a6b35,0x435b33,0x54763a,0x677d39,0x537241,0x385b37};
    for (auto base:sites)
    {
        uint32_t hash=uint32_t(int32_t(base.x*10))*2654435761u ^ uint32_t(int32_t(base.y*10))*2246822519u;
        hash^=hash>>15; hash*=3266489917u; hash^=hash>>16;
        const double h=7.+double(hash&255u)*.032;
        const double radius=2.2+double((hash>>8)&255u)*.007;
        const double angle=double(hash>>16)*Tau/65536.;
        const auto tint=colours[hash%6];
        base.z=terrain.z(base);
        m.frustum(base,-.5,h*.44,.24,.14,0x634635,Plain,4);
        // Two lobed rings, a low shaded skirt and a lit crown.
        constexpr int sides=7;
        // Oblique metre coordinates keep the sides and tops from sharing
        // the old collapsed ring UVs. Each tree has one stable gust phase.
        const double phase=double(hash>>16)/65536.;
        const int32_t bot=m.point(base+Vec{0,0,h*.26},{0,0,-1},0x273c21,Foliage,0.,h*.26,phase);
        for (int k=0;k<2;++k) for (int j=0;j<sides;++j)
        {
            const double a=angle+Tau*(j+k*.33)/sides;
            const double q=.5+.5*std::sin(a*3.+angle*1.3);
            const Vec d{std::cos(a),std::sin(a),0};
            const Vec p=base+d*(radius*(.82+q*.21-k*.2))+Vec{0,0,h*(.445+.35*k+.085*q)};
            const Vec local=p-base;
            m.point(p,(d+Vec{0,0,k?.66:-.34}).unit(),k?tint:0x37562b,Foliage,
                    local.x+.32*local.y,local.z+.44*local.y,phase);
        }
        const int32_t tip=m.point(base+Vec{0,0,h},{0,0,1},tint,Foliage,0.,h,phase);
        for (int j=0;j<sides;++j)
        {
            const int32_t a=bot+1+j,b=bot+1+(j+1)%sides;
            m.tri(bot,b,a); m.tri(a,b,b+sides); m.tri(a,b+sides,a+sides); m.tri(a+sides,b+sides,tip);
        }
    }
}
inline bool surveyed(Reader r,Mesh& mesh,Course* route=nullptr)
{
    const auto count=r.read<uint32_t>();
    if (!r.ok || !count || count>2000000 || r.left!=size_t(count)*37) return false;
    static constexpr uint32_t palette[]={0,0xccc9c1,0x797b7a,0x3d596a,0xbc4738,0xe6e5df,0x243951,0xb9c4c5,0x618479};
    for (uint32_t j=0;j<count;++j)
    {
        auto k=r.read<uint8_t>();
        if (k<1 || k>8) return false;
        Vec v[3];
        for (auto& p:v)
        {
            p={r.read<float>(),r.read<float>(),r.read<float>()};
            if (!std::isfinite(p.x+p.y+p.z)) return false;
        }
        if (route && v[0].y>1000.) route->hall.push_back({v[0],v[1],v[2]});
        mesh.face(v[0],v[1],v[2],palette[k],k==3?Glass:Plain);
    }
    return r.ok;
}
inline Mesh landmarks(const Course& route,const Terrain& dem)
{
    Mesh m;
    // The CN Tower's three tapering buttresses, observation decks and broadcast mast.
    const Vec center{0,0,dem.z({})};
    auto layer=[&](double z,double h,double r,double rr,uint32_t color,Surface surf=Plain,int steps=64)
    { m.frustum(center,z,h,r,rr,color,surf,steps); };
    layer(-3,333,13,6.5,0xc6c1b3);
    for(int i=0;i<3;++i)
    {
        const double angle=Tau*i/3+.13;
        const Vec e{std::cos(angle),std::sin(angle),0.},b{-e.y,e.x,0.},up{0,0,332};
        Vec foot=center+e*26, end=center+up+e*7;
        for (int s:{-1,1})
            m.panel(center+b*(9*s),foot+b*(2*s),end+b*(1.2*s),center+up+b*(5*s),0xd7d2c6);
        m.panel(foot-b*2,foot+b*2,end+b*1.2,end-b*1.2,0xabaa9e);
        m.panel(foot+e*.03-b*.85, foot+e*.03+b*.85,end+e*.03+b*.5,end+e*.03-b*.5,0x476076);
    }
    layer(326,339,8,21,0xbfbab2); layer(339,341,21,22,0xe3ded5);
    layer(341,346,22,21,0x34505e,Glass); layer(346,348,21,22,0xdad1c3);
    layer(348,352,22,20,0x476373,Glass); layer(352,355,20,20,0xcacac5);
    layer(355,362,20,17.5,0x8f9295); layer(362,363,17.5,4,0xf4f4ef);
    layer(363,440,4.4,3.1,0xccccbe); layer(440,446,3.1,8.8,0xdbd9cf);
    layer(446,449,8.8,8.8,0x415c69); layer(449,453,8.8,3,0xebe4dd);
    for (int i=0;i<12;++i)
        layer(453.+i*8.33,453.+(i+1)*8.33,2.5-.17*i,2.33-.17*i,i%2?0xebeeea:0xab4131,Plain,18);
    layer(552.96,553.33,.7,.1,0xff3f1b,Light,12);
    // Rogers Centre footprint, two levels of glazed concourse, ribbed retractable shell.
    const Vec base=route.dome+Vec{0,0,dem.z(route.dome)};
    m.frustum(base,-4,29,117,125,0xb0aba2,Brick,112,.928);
    m.frustum(base,29,38,125,125,0x505c63,Glass,112,.928);
    m.frustum(base,38,42,125,125,0xa3a3a1,Plain,112,.928);
    for (int i=0;i<28;++i)
    {
        const double a=Tau*i/112.,b=Tau*(i+1)/112.;
        m.frustum(base,42+33*std::sin(a),42+33*std::sin(b),125*std::cos(a),std::max(.001,125*std::cos(b)),i%5?0xdbdcd9:0xbfc5c4,Plain,112,.928);
    }
    return m;
}
inline Mesh airplane()
{
    Mesh m;
    const Vec tip{0,2.,.025},base{0,-1.1,-.33};
    for (int side:{-1,1})
    {
        const double s=double(side);
        const Vec root{s*.155,-.99,.02},end{s*1.68,-1.35,.19},fold{s*.92,-1.18,.03};
        m.face(tip,root,base,0xb8ccdb,Paper);
        m.face(tip,fold,root,side==1?0xfaeee1:0xf3f7fa,Paper);
        m.face(tip,end,fold,side==1?0xfffaf1:0xd6e1ec,Paper);
        const Vec a=end*.9+fold*.1;
        m.face(tip+Vec{0,0,.005},end+Vec{0,0,.005},a+Vec{0,0,.005},0xfa5427,Paper);
        m.face(a+Vec{0,0,.005},end+Vec{0,0,.005},end+Vec{0,.15,.27},0xe65432,Paper);
    }
    return m;
}
inline Mesh hoop(double r)
{
    Mesh m;
    for (int j=0;j<96;++j)
    {
        for (int k=0;k<8;++k)
        {
            auto p=[r](int i,int l)
            {
                const double theta=i*Tau/96,phi=l*Tau/8;
                const double d=r+1.3*std::cos(phi);
                return Vec{std::cos(theta)*d,1.3*std::sin(phi),std::sin(theta)*d};
            };
            m.panel(p(j,k),p(j+1,k),p(j+1,k+1),p(j,k+1),j%12<2?0xfef6cb:0xff933d,Light);
        }
    }
    return m;
}
}
