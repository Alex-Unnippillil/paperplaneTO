#include "../Source/PaperplaneTO/StreamPlan.h"
#include <cassert>
#include <iostream>

int main()
{
    using namespace PTO;
    StreamPlan plan;
    Flight flight;
    flight.pos={-490.,-980.,290.};
    assert(plan.update(flight));
    for (int i=0;i<600;++i) assert(!plan.update(flight));
    flight.pos.z+=100.;
    assert(!plan.update(flight));
    flight.yaw=Tau/2;
    assert(plan.update(flight));
    assert(plan.offset.y<0.);
    flight.speed=88.;
    flight.yaw=Tau/4;
    assert(plan.update(flight));
    assert(plan.offset.x==Range::lead);
    assert(plan.score(3400.*3400.,4500.*4500.)<plan.score(3510.*3510.,2260.*2260.));
    assert(plan.score(6000.*6000.,4750.*4750.)<plan.score(6000.*6000.,7250.*7250.));

    // At maximum speed, including a sudden reversal, every local cell remains
    // inside the last scheduled radius. Retention covers the entire request set.
    int scans=0;
    for (int frame=0;frame<4800;++frame)
    {
        if (frame==2400) flight.yaw=-Tau/4;
        flight.pos=flight.pos+flight.nose()*(88./60.);
        const bool changed=plan.update(flight);
        scans+=int(changed);
        if (frame==2400) assert(changed);
        assert(StreamPlan::horizontalSq(flight.pos-plan.origin)<StreamPlan::step*StreamPlan::step);
        for (int a=-11;a<=11;++a) for (int b=-11;b<=11;++b)
        {
            const Vec centre{1000.*(std::floor(flight.pos.x*.001)+a)+500.,
                             1000.*(std::floor(flight.pos.y*.001)+b)+500.,0.};
            const double now=StreamPlan::horizontalSq(centre-flight.pos);
            const bool scheduled=Range::wants(StreamPlan::horizontalSq(centre-plan.origin),
                                              StreamPlan::horizontalSq(centre-plan.origin-plan.offset));
            if (Range::within(now,Range::prefetch-StreamPlan::step)) assert(scheduled);
            if (scheduled) assert(Range::within(now,Range::keep));
        }
    }
    assert(scans>=86 && scans<=90);
    flight.pos={9874,14170,330};
    assert(plan.update(flight));
    plan.valid=false;
    assert(plan.update(flight));
    std::cout<<"Stream plan passed, "<<scans<<" scans in 4800 simulated frames.\n";
}
