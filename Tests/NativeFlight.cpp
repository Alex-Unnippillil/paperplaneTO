// Run from the repository root. Requires the platform C++20 compiler and zlib headers.
#include "../Source/PaperplaneTO/PaperGeometry.h"
#include "../Source/PaperplaneTO/PaperWeather.h"
#include <cassert>
#include <fstream>
#include <iostream>
#include <iterator>
#include <cstdlib>
#include <map>
#include <string>
#include <zlib.h>

namespace
{
std::vector<uint8_t> load(const char* name)
{
    std::ifstream f(name,std::ios::binary);
    assert(f.good());
    return std::vector<uint8_t>(std::istreambuf_iterator<char>(f),{});
}
PTO::Reader bytes(const std::vector<uint8_t>& data) {return {data.data(),data.size()};}
// Minimal numeric-array reader for the checked-in Route.json test fixture.
// The game uses Unreal's JSON parser.
std::vector<double> numbers(const std::string& json,const std::string& key)
{
    const size_t start=json.find("\""+key+"\"");
    assert(start!=std::string::npos);
    size_t i=json.find(':',start)+1;
    const size_t end=json.find_first_of("\"}",i);
    std::vector<double> out;
    while (i<end)
    {
        char* p=nullptr;
        double value=std::strtod(&json[i],&p);
        if (p==&json[i]) ++i;
        else {out.push_back(value);i=size_t(p-json.data());}
    }
    return out;
}
std::vector<PTO::Vec> locations(const std::string& json,const std::string& key)
{
    const auto n=numbers(json,key);
    assert(n.size()%3==0 && !n.empty());
    std::vector<PTO::Vec> pts;
    for (size_t i=0;i<n.size();i+=3) pts.push_back({n[i],n[i+1],n[i+2]});
    return pts;
}
void checkWeather()
{
    using Mode=PTO::WeatherMode;
    PTO::Weather autoSky;
    for (int i=0;i<1200;++i) autoSky.tick(1./60.,false);
    assert(autoSky.cycle==0. && autoSky.air.rain==0.);
    // Two complete loops. The wrap and each key must be continuous.
    for (int second=1;second<=360;++second)
    {
        for (int i=0;i<60;++i)
        {
            const auto prev=autoSky.air;
            autoSky.tick(1./60.,true);
            assert(std::abs(autoSky.air.rain-prev.rain)<.002);
            assert(std::abs(autoSky.air.mist-prev.mist)<.002);
            assert(autoSky.wet>=0. && autoSky.wet<=1. && autoSky.gust()>=0. && autoSky.gust()<=1.);
        }
        if (second%180==50) assert(autoSky.air.mist>.84 && autoSky.air.rain<.001);
        if (second%180==105) assert(autoSky.air.rain>.96 && autoSky.wet>.98);
        if (second%180==0) assert(autoSky.air.mist<.001 && autoSky.air.rain<.001);
    }
    PTO::Weather sky;
    for (Mode mode:{Mode::Clear,Mode::Mist,Mode::Rain,Mode::Storm})
    {
        const auto before=sky.air;
        sky.next();
        assert(sky.mode==mode && sky.air.rain==before.rain);
        for (int i=0;i<360;++i) sky.tick(1./60.,true);
        const auto goal=PTO::forecast(mode,0.);
        assert(std::abs(sky.air.rain-goal.rain)<.01 && std::abs(sky.air.mist-goal.mist)<.01);
    }
    // The same drop stays fixed in the world when the eye moves. At high
    // flight speeds only the apparent streak direction changes.
    int visible=0;
    const PTO::Vec eye{-12341.7,5493.1,157.8},delta{.07,.12,.05};
    for (uint32_t i=0;i<1792;++i)
    {
        const auto a=PTO::raindrop(i,eye,{},sky);
        if (a.opacity<.05) continue;
        ++visible;
        assert(a.head.len()>1.6 && a.head.len()<18. && a.opacity<.45);
        const auto b=PTO::raindrop(i,eye+delta,{0.,88.,0.},sky);
        assert((b.head+delta-a.head).len()<1.e-8 && b.tail.y>b.head.y && a.tail.z>a.head.z);
        assert(std::abs(a.side.dot(a.tail-a.head))<1.e-10 && a.side.len()<.02);
    }
    assert(visible>300);
    sky.next();
    assert(sky.mode==Mode::Auto && sky.cycle==0.);
    for (int i=0;i<300;++i) sky.tick(1./60.,false);
    assert(sky.air.rain<.01 && sky.wet>.5);
    for (int i=0;i<3600;++i) sky.tick(1./60.,false);
    assert(sky.wet<.01);
    std::cout<<"Weather loops, preset transitions and "<<visible<<" storm streaks passed.\n";
}
void check(const PTO::Mesh& m)
{
    assert(m.index.size()%3==0);
    for (auto i:m.index) assert(i>=0 && size_t(i)<m.verts.size());
    for (const auto& v:m.verts) assert(std::isfinite(v.p.x+v.p.y+v.p.z+v.u+v.v+v.normal.len()));
}
}

int main(int argc,char** argv)
{
    checkWeather();
    PTO::Flight f,boost,dive,bank;
    for (int i=0;i<240;++i)
    {
        f.step(1./120,0,0,false);
        boost.step(1./120,0,0,true);
        dive.step(1./120,0,-1,false);
        bank.step(1./120,1,.6,false);
    }
    assert(f.pos.y>70. && f.pos.z<0. && boost.pos.y>f.pos.y && boost.energy<.6);
    assert(dive.speed>f.speed && dive.pos.z<f.pos.z && bank.pos.z>0 && bank.pos.x>0);
    assert(PTO::nearest({0,0,0},{0,100,0},{10,45,0})==10.);
    PTO::Solid box;
    box.ring={{1,1},{2,1},{2,3},{1,3}};
    box.top=5.; box.bounds();
    assert(box.contains({1.5,2,3}) && !box.contains({1.5,2,6}) && !box.contains({.5,1,3}));
    // Camera must retract in front of a narrow wall even if the destination
    // point is free, and wing contacts must precede centreline penetration.
    const auto slab=[](PTO::Vec p){return p.y<=-3. && p.y>=-3.25;};
    const PTO::Vec cam=PTO::safeCamera({0,0,10},{0,-8,12},slab);
    assert(cam.y>-3 && cam.y<-2 && !slab(cam));
    assert(PTO::safeCamera({0,0,10},{0,-2,11},slab).y==-2.);
    assert(PTO::intersectsPlane(PTO::Flight{},[](PTO::Vec p){return p.x>1.5;}));
    assert(!PTO::intersectsPlane(PTO::Flight{},[](PTO::Vec p){return p.x>2.;}));
    assert(PTO::Range::wants(9000.*9000.,7750.*7750.));
    assert(!PTO::Range::wants(9800.*9800.,8550.*8550.));
    assert(PTO::Range::within(9000.*9000.,PTO::Range::keep));
    auto raw=load("Content/City/Terrain.bin");
    PTO::Terrain ground;
    assert(ground.load(bytes(raw)));
    assert(ground.z({})>=0. && ground.z({})<90.);
    check(PTO::airplane()); check(PTO::hoop(65.)); check(PTO::landmarks({},ground));
    std::vector<PTO::Record> index;
    assert(!PTO::readIndex({raw.data(),3},index));
    std::cout<<"Flight and terrain tests passed. Tower ground "<<ground.z({})<<" m above lake.\n";
    if (argc==2 && std::string(argv[1])=="--flight-only") return 0;
    auto city=load("Content/City/Toronto.0.bin");
    for (auto file:{"Content/City/Toronto.1.bin","Content/City/Toronto.2.bin"})
    {
        const auto chunk=load(file);
        city.insert(city.end(),chunk.begin(),chunk.end());
    }
    assert(PTO::readIndex(bytes(city),index));
    std::map<std::pair<int,int>,PTO::Tile> downtown;
    const auto route=load("Content/City/Route.json");
    const std::string json(route.begin(),route.end());
    const auto spawns=locations(json,"spawns");
    PTO::Course circuit;
    circuit.start=locations(json,"start").front();
    circuit.gates=locations(json,"gates");
    circuit.radius=numbers(json,"radius").at(0);
    const auto stadium=numbers(json,"rogers");
    circuit.dome={stadium.at(0),stadium.at(1),0};
    PTO::Mesh landmarks;
    assert(PTO::surveyed(bytes(load("Content/City/Landmarks.bin")),landmarks,&circuit));
    check(landmarks);
    check(PTO::horizon(ground));
    assert(circuit.landmarkHit({227.83,1254.12,100.},ground));
    assert(!circuit.landmarkHit({227.83,1254.12,130.},ground));
    PTO::Canopy trees;
    auto canopyBytes=load("Content/City/Canopy.bin");
    assert(!PTO::readCanopy({canopyBytes.data(),canopyBytes.size()-1},trees));
    assert(PTO::readCanopy(bytes(canopyBytes),trees));
    size_t solids=0,triangles=0,batches=0,treesAdded=0,combinedTriangles=0,docks=0,shores=0;
    for (const auto& rec:index)
    {
        std::vector<uint8_t> tileBytes(rec.raw);
        uLongf n=rec.raw;
        assert(uncompress(tileBytes.data(),&n,city.data()+rec.offset,rec.compressed)==Z_OK && n==uLongf(rec.raw));
        PTO::Tile tile;
        if (!tile.decode(bytes(tileBytes),rec,ground)) {std::cerr<<"bad tile "<<rec.x<<','<<rec.y<<"\n"; return 2;}
        check(tile.terrain); check(tile.buildings);
        solids+=tile.solids.size(); triangles+=(tile.terrain.index.size()+tile.buildings.index.size())/3;
        PTO::Tile baked;
        assert(baked.decode(bytes(tileBytes),rec,ground,false));
        assert(baked.terrain.index.empty() && baked.buildings.index.empty() && baked.solids.size()==tile.solids.size());
        for (size_t i=0;i<tile.solids.size();++i) assert(baked.solids[i].top==tile.solids[i].top);
        const auto expected=tile.buildings.index.size()+tile.terrain.index.size();
        tile.terrain.append(tile.buildings);
        assert(tile.terrain.index.size()==expected && expected>0);
        for (const auto& v:tile.terrain.verts)
        {
            if (v.surface==PTO::Shore && v.p.z<-.4) ++shores;
            if (v.surface==PTO::Dock) { ++docks; assert(v.p.z==.35); }
            if (v.surface==PTO::Runway) assert(v.u==v.p.x && v.v==v.p.y);
            if (v.surface==PTO::Roof) assert(v.p.z+.001>=ground.z(v.p)+.5);
        }
        auto sites=trees.find({rec.x,rec.y});
        if (sites!=trees.end())
        {
            const size_t first=tile.terrain.verts.size();
            PTO::addCanopy(tile.terrain,ground,sites->second);
            size_t crowns=0;
            for (size_t i=first;i<tile.terrain.verts.size();++i)
            {
                const auto& v=tile.terrain.verts[i];
                if (v.surface!=PTO::Foliage) continue;
                assert(v.seed>=0. && v.seed<1. && v.v>1. && std::abs(v.u)<4.4);
                if (v.normal.z==1.) ++crowns;
            }
            assert(crowns==sites->second.size());
            treesAdded+=sites->second.size();
        }
        check(tile.terrain);
        combinedTriangles+=tile.terrain.index.size()/3;
        ++batches;
        for (const auto p:spawns) assert(!tile.contains(p) && ground.z(p)<p.z);
        if (std::abs(rec.x)<=4 && std::abs(rec.y)<=4)
        {
            tile.terrain={}; tile.buildings={};
            downtown.emplace(std::make_pair(rec.x,rec.y),std::move(tile));
        }
    }
    assert(batches==index.size() && docks>0 && shores>0 && treesAdded>0);
    std::cout<<batches<<" nonempty mesh inputs, "<<treesAdded<<" canopy sites, "<<combinedTriangles<<" triangles with trees, "<<docks/4<<" dock panels, "<<shores/2<<" shoreline panels.\n";
    PTO::Flight pilot;
    pilot.pos=circuit.start;
    pilot.yaw=PTO::course(circuit.start,circuit.gates.front());
    for (auto goal:circuit.gates)
    {
        const double timeout=pilot.elapsed+70.;
        while ((goal-pilot.pos).len()>circuit.radius*.75)
        {
            const double heading=std::remainder(PTO::course(pilot.pos,goal)-pilot.yaw,PTO::Tau);
            const auto delta=goal-pilot.pos;
            const double up=std::atan2(delta.z,std::hypot(delta.x,delta.y))+.026+.043*std::abs(pilot.bank);
            pilot.step(1./120,heading*2.4,up/.74,false);
            assert(pilot.elapsed<timeout);
            auto p=pilot.pos;
            const bool hit=PTO::intersectsPlane(pilot,[&](PTO::Vec q){
                if (circuit.landmarkHit(q,ground) || q.z<ground.z(q)+.9) return true;
                for (int x=-1;x<=1;++x) for (int y=-1;y<=1;++y)
                {
                    auto it=downtown.find({int(std::floor(q.x/1000.))+x,int(std::floor(q.y/1000.))+y});
                    if (it!=downtown.end() && it->second.contains(q)) return true;
                }
                return false;
            });
            if (hit) {std::cerr<<"Route blocked at "<<p.x<<","<<p.y<<","<<p.z<<" heading to "<<goal.x<<","<<goal.y<<"\n";return 3;}
        }
    }
    std::cout<<"Feedback-guided flight passed "<<circuit.gates.size()<<" gates in "<<pilot.elapsed<<" simulated seconds.\n";
    std::cout<<index.size()<<" tiles, "<<solids<<" building solids, "<<triangles<<" triangles, "<<landmarks.index.size()/3<<" landmark triangles\n";
    return 0;
}
