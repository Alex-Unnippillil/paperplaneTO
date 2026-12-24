// Metres, seconds and normalized intensities. Rendering changes leave race physics alone.
#pragma once
#include "PaperCore.h"

namespace PTO
{
enum class WeatherMode { Auto,Clear,Mist,Rain,Storm };
struct Conditions
{
    double mist,rain,wind;
};
inline double ramp(double a,double b,double x)
{
    const double t=clamp((x-a)/(b-a),0.,1.);
    return t*t*(3.-2.*t);
}
inline Conditions forecast(WeatherMode mode,double seconds)
{
    constexpr Conditions clear{0.,0.,.14},mist{.88,0.,.21},rain{.48,.53,.53},storm{.74,1.,1.};
    if (mode==WeatherMode::Clear) return clear;
    if (mode==WeatherMode::Mist) return mist;
    if (mode==WeatherMode::Rain) return rain;
    if (mode==WeatherMode::Storm) return storm;
    struct Key {double time; Conditions value;};
    constexpr Key keys[]={{0,clear},{20,clear},{50,mist},{85,rain},{105,storm},
                          {125,rain},{148,mist},{170,clear},{180,clear}};
    const double phase=std::fmod(seconds,180.);
    Key prev=keys[0];
    for (const Key& next:keys)
    {
        if (phase<next.time)
        {
            const double t=ramp(prev.time,next.time,phase);
            const auto a=prev.value,b=next.value;
            return {a.mist+(b.mist-a.mist)*t,a.rain+(b.rain-a.rain)*t,a.wind+(b.wind-a.wind)*t};
        }
        prev=next;
    }
    return clear;
}
struct Weather
{
    WeatherMode mode=WeatherMode::Auto;
    Conditions air=forecast(WeatherMode::Clear,0.);
    double cycle=0.,elapsed=0.,wet=0.,drift=0.;
    void next()
    {
        mode=mode==WeatherMode::Storm?WeatherMode::Auto:WeatherMode(int(mode)+1);
        cycle=0.;
    }
    double gust() const
    {
        return air.wind*(.85+.1*std::sin(.81*elapsed)+.05*std::sin(2.12*elapsed));
    }
    void tick(double dt,bool flying)
    {
        elapsed+=dt;
        if (flying && mode==WeatherMode::Auto) cycle=std::fmod(cycle+dt,180.);
        const Conditions goal=forecast(mode,cycle);
        air.mist=ease(air.mist,goal.mist,.78,dt);
        air.rain=ease(air.rain,goal.rain,1.1,dt);
        air.wind=ease(air.wind,goal.wind,.9,dt);
        // Roads stay damp through a clearing sky. Integrate wind so gusts never
        // teleport the rain field when switching presets.
        const double target=std::min(1.,air.rain*1.55);
        wet=ease(wet,target,target>wet?.64:.095,dt);
        drift+=dt*(.6+7.*gust());
    }
};
struct Streak
{
    Vec head,tail,side;
    double opacity;
};
// Periodic world-space rain. Recycling happens in an invisible shell outside
// the 18 m draw radius. Coordinates only become camera relative at upload.
inline Streak raindrop(uint32_t id,Vec eye,Vec velocity,const Weather& weather)
{
    uint32_t state=id;
    auto sample=[&]()
    {
        state=state*747796405u+2891336453u;
        uint32_t bits=((state>>((state>>28u)+4u))^state)*277803737u;
        return double((bits>>22u)^bits)/4294967296.;
    };
    auto wrap=[](double d){return d-40.*std::floor(d/40.+.5);};
    const double speed=6.+4.5*sample(),size=sample();
    const Vec p{wrap(40.*sample()+weather.drift-eye.x),wrap(40.*sample()+.36*weather.drift-eye.y),
                wrap(40.*sample()-speed*weather.elapsed-eye.z)};
    const double r=p.len();
    const double opacity=ramp(1.6,4.,r)*(1.-ramp(13.,18.,r))*(.2+.24*size)*
        ramp(0.,.19,weather.air.rain)*ramp(0.,.2,weather.air.rain+.2-sample());
    if (opacity<=0.) return {};
    const double wind=.6+7.*weather.gust();
    const Vec travel=(Vec{wind,.36*wind,-speed}-velocity)*(.019+.015*size);
    const Vec side=p.cross(travel).unit()*((.004+.00032*r)*(.75+.52*size));
    return {p,p-travel,side,opacity};
}
}
