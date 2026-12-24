#pragma once
#include "PaperCore.h"

namespace PTO
{
// Metres in the same horizontal plane as the 1 km cell centres.
// Reuse the sorted queue between scans, including while a district loads.
struct StreamPlan
{
    static constexpr double step=80.,turn=160.;
    Vec origin{},offset{};
    bool valid=false;

    static double horizontalSq(Vec v) { return v.x*v.x+v.y*v.y; }
    bool update(const Flight& f)
    {
        const Vec next=f.nose()*clamp(f.speed*18.,0.,Range::lead);
        if (valid && horizontalSq(origin-f.pos)<step*step && horizontalSq(offset-next)<turn*turn)
            return false;
        origin=f.pos;
        offset=next;
        valid=true;
        return true;
    }
    double score(double currentSq,double aheadSq) const
    {
        if (Range::within(currentSq,Range::warm)) return currentSq;
        // A turn cannot make a distant block outrank the safety ring.
        return Range::warm*Range::warm+std::min(currentSq,aheadSq);
    }
};
static_assert(Range::prefetch+Range::lead+StreamPlan::step<Range::keep);
}
