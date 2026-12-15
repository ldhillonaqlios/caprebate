/* THE CALCULATOR'S SOURCE - EDIT HERE. The shared CB_ layer: 24 modules.
   Phase 161f, 5 Nov 2026: this file is the source. The text between the
   PAGE fences below is copied into "Caprebate site.html" by `npm run page`
   (tools/build.cjs, then tools/page-from-engine.cjs). Never edit the
   calculator inside the page: `node tools/verify-page.cjs` fails while the
   page's copy differs from this file by one byte. See EXTRACTION.md.
   A new CB_ module needs adding to every module.exports and require list.

   NO "use strict" HERE, DELIBERATELY. The site's script is sloppy mode
   and so is the harness's `new Function` lift. Adding strict mode would
   change the semantics of the very code every figure comes from.
*/

/* @@CAPREBATE-PAGE-OPEN@@ */
var CB_PLANT = (function(){

  /* Route codes carried by every taxonomy row. See Rulebook D section 4. */
  var ROUTE = {
    IF:        "IF",         /* s.23(2)  - integral feature / thermal insulation
                                / personal security / software. Plant regardless
                                of function. Special rate. */
    LISTC_CL:  "LISTC→CL", /* s.23(3)  - List C. Exclusion lifted ONLY. */
    CL:        "CL",         /* no statutory exclusion; ordinary common-law test */
    S25:       "S25",        /* building alteration incidental to installing plant */
    EXCL:      "EXCL"        /* excluded, no route back */
  };

  /* THE D-1 RULE. True means the row is not claimable on the statutory list
     alone and needs a function finding on this trade's facts. */
  function commonLawRequired(route){
    return route === ROUTE.LISTC_CL || route === ROUTE.CL;
  }

  /* A row that needs the common-law test but has no function finding recorded
     against it is not a claim. The conservative position is nil for that row,
     not the list-derived percentage. */
  function rowQualifies(row){
    if(row.route === ROUTE.EXCL) return false;
    /* D-6: the insulate-or-enclose carve-out runs before anything else it
       could rescue the row on, and it is terminal where it bites. */
    var co = encloseCarveOut(row);
    if(co.open) return null;                                  /* CTA call, not ours */
    if(co.applies) return false;
    if(!commonLawRequired(row.route)) return true;           /* IF / S25 */
    /* D-7: durability is part of the same common-law enquiry as the function
       finding, so it runs on exactly the rows that need one. */
    var dur = durabilityTest(row);
    if(dur.open) return null;                                 /* CTA call, not ours */
    if(!dur.passes) return false;
    return row.function_finding === true;                     /* LISTC->CL / CL */
  }

  /* Caveats the reveal must carry wherever a figure has been built from a
     band that was itself derived from the pre-D-1 taxonomies. */
  function bandCaveats(){
    return [
      "the sector yield band used to size this figure is assessed, not independently calibrated — it is Cap Rebate’s own reading of typical fixture density for the sector (Rulebook I, awaiting chartered tax adviser review), not a benchmarked or independently verified rate, so the figure is a pre-diligence ceiling rather than a valuation",
      "the fixture lists behind this band include items that reach the claim through List C — List C lifts the statutory exclusion but does not by itself make an item plant, so the final schedule may be smaller than the band suggests",
      "items that are integral features (electrical, cold water, heating, ventilation, lifts) qualify regardless of what they do; List C items have to be shown to be apparatus of this trade"
    ];
  }

  /* ---------------------------------------------------------------------
     D-3 (12843118606) — the two rescues, resolved in the statutory order.

     P3 (s.23(2)) runs BEFORE P4 (s.23(3) List C), and the order is not
     presentational. If an item is an integral feature the analysis stops:
     it qualifies, no List C item is needed and no function has to be proved.
     An engine that reaches for List C first applies the common-law test to
     lighting, ventilation and cold water — items Parliament removed from that
     test in 2008 — and loses claims it should have won.

     Conversely s.23(3) only lifts the exclusion. It changes the question from
     "is it excluded?" to "is it plant?"; it does not answer the second.
     --------------------------------------------------------------------- */
  function resolveRescue(row){
    /* P3 first. */
    if(row.rescue_route === "s23_2_integral")
      return { route:ROUTE.IF,  pool:"SR", commonLaw:false,
               why:"integral feature under s.33A \u2014 plant regardless of function" };
    if(row.rescue_route === "s23_2_other")
      return { route:ROUTE.IF,  pool:"SR", commonLaw:false,
               why:"rescued by s.23(2) \u2014 plant regardless of function" };

    /* P4 second, and it does not finish the analysis. */
    if(row.rescue_route && row.rescue_route.indexOf("list_c") === 0)
      return { route:ROUTE.LISTC_CL, pool:"MP", commonLaw:true,
               why:"List C lifts the ss.21-22 exclusion; whether it is plant still turns on what it does in this trade" };

    if(row.rescue_route === "s25")
      return { route:ROUTE.S25, pool:null, commonLaw:false,
               why:"building alteration incidental to installing plant \u2014 follows the plant it serves" };

    if(row.rescue_route === "excluded")
      return { route:ROUTE.EXCL, pool:null, commonLaw:false,
               why:"excluded with no route back into a plant and machinery claim" };

    /* An open pool call. The row has been argued off the integral-feature
       route onto trade function, which means it PICKS UP the common-law test
       it would not have carried at SR. The faster pool and the harder
       evidential burden travel together — the engine must not resolve this. */
    if(row.rescue_route === "s23_2_integral_or_none")
      return { route:ROUTE.CL, pool:"APPORTION", commonLaw:true, contested:true,
               why:"open pool call \u2014 argued as trade apparatus rather than an integral feature, which moves it off the route that would have exempted it from the function test" };

    /* No statutory exclusion engaged, or none that survives: ordinary test. */
    return { route:ROUTE.CL, pool:"MP", commonLaw:true,
             why:"no statutory rescue \u2014 stands or falls on the common-law test alone" };
  }

  /* ---------------------------------------------------------------------
     D-6 (12843022017) — the insulate-or-enclose carve-out.

     s.23(4) and s.33A(6) carry identical wording: the rescue does NOT extend
     to an asset whose PRINCIPAL PURPOSE is to insulate or enclose the interior
     of a building, or to provide an interior wall, floor or ceiling intended
     to remain permanently in place. s.23(4) applies to List C items 1-16 only;
     s.33A(6) applies to integral features.

     Bites hardest on suspended ceilings installed to conceal services, on
     acoustic linings, and on partitions that never move.

     WHERE IT IS UNRESOLVED THE ENGINE MUST NOT DECIDE. s.33A(5)(c) expressly
     brings in "any floor or ceiling comprised in" a ventilation system while
     s.33A(6) excludes anything whose principal purpose is to provide a
     permanent ceiling. On a plenum ceiling in a clinical area these pull in
     opposite directions, and which governs is CTA open question 3 on
     Rulebook D. Those rows return open:true and are surfaced, not resolved.
     --------------------------------------------------------------------- */
  function encloseCarveOut(row){
    var v = row && row.enclose_carveout;

    if(v === "open_cta_q3")
      return { applies:null, open:true, provision:"s.33A(6) v s.33A(5)(c)",
               why:"s.33A(5)(c) brings in any floor or ceiling comprised in a ventilation system; s.33A(6) excludes anything whose principal purpose is to provide a permanent ceiling. Unresolved \u2014 CTA open question 3." };

    if(v === "s23_4" || v === "s33A_6"){
      /* A principal-purpose test. Only a function finding on this asset can
         answer it, and absent one the conservative answer is that it bites. */
      if(row.principal_purpose_trade === true)
        return { applies:false, open:false, provision:(v === "s23_4" ? "s.23(4)" : "s.33A(6)"),
                 why:"evidenced as provided mainly for the requirements of the trade rather than to insulate or enclose the interior" };
      return { applies:true, open:false, provision:(v === "s23_4" ? "s.23(4)" : "s.33A(6)"),
               why:"principal purpose not evidenced as trade-related \u2014 the carve-out is assumed to bite and the row does not qualify" };
    }

    return { applies:false, open:false, provision:null, why:null };
  }

  /* ---------------------------------------------------------------------
     D-7 (12843120389) — the durability (two-year) test.

     An asset with an expected life of under two years is not plant. The test
     sits inside the COMMON-LAW enquiry (Rulebook D, P5), which means an item
     deemed plant by s.23(2) never reaches it: an integral feature qualifies
     regardless of function, and durability is a question about function.

     Rulebook D section 6 question 7 asks the CTA whether the test presents a
     live issue for items with short clinical replacement cycles. Until that
     is answered the chattel bundles are marked for review, not decided.
     --------------------------------------------------------------------- */
  function durabilityTest(row){
    var d = row && row.durability;

    if(d === "not_tested")
      return { passes:true, tested:false, open:false,
               why:"deemed plant by s.23(2), or following the plant under s.25 \u2014 the common-law test, and with it durability, is never reached" };

    if(d === "review_short_cycle")
      return { passes:null, tested:true, open:true,
               why:"a loose-equipment bundle, not a single asset. Items inside it with a replacement cycle under two years are not plant, and are usually the same items the accountant has already claimed through AIA \u2014 CTA open question 7" };

    /* An explicit expected life always wins over the taxonomy default. */
    if(typeof row.expected_life_years === "number")
      return { passes: row.expected_life_years >= 2, tested:true, open:false,
               why: row.expected_life_years >= 2
                    ? "expected life of " + row.expected_life_years + " years"
                    : "expected life under two years \u2014 fails durability and is not plant" };

    return { passes:true, tested:true, open:false,
             why:"fixed installation with a life well beyond two years" };
  }

  /* A row caught by the carve-out has no second route. Item 7 sound insulation
     and item 13 partitions are not integral features and have no other List C
     item, so the carve-out is terminal for them. */
  function carveOutIsTerminal(row){
    return !!(row && (row.enclose_carveout === "s23_4" || row.enclose_carveout === "s33A_6"));
  }

  return { ROUTE:ROUTE, commonLawRequired:commonLawRequired,
           rowQualifies:rowQualifies, bandCaveats:bandCaveats,
           resolveRescue:resolveRescue, encloseCarveOut:encloseCarveOut,
           carveOutIsTerminal:carveOutIsTerminal, durabilityTest:durabilityTest };
})();


/* ---------------------------------------------------------------------------
   CB_CTA — THE SWITCHBOARD.   Phase 51.   Board 18422317809.

   ENGINE READINGS ARE LOGGED HERE WHOSE CORRECTION TURNS ON A QUESTION ONLY A
   CHARTERED TAX ADVISER CAN ANSWER. Every one of them is built. Every one of
   them is OFF.   (Ten until 7 September 2026; Phase 96 added the eleventh,
   transaction_tax_in_base, and Phase 113j the twelfth, grant_after_ceilings,
   on 10 September 2026; Phase 129 added five on 12 September 2026, and
   Phase 129a one more, lease_premium_not_item9, on 13 September 2026 - all at
   the bottom of the table. engine/tools/verify-page.cjs counts them live;
   count them there, not here.)

   THE RULE, AND IT IS NOT NEGOTIABLE
     The default for every switch below is the behaviour the engine has TODAY.
     Not the reading the rulebooks think is right. Not the more likely answer.
     Not the conservative one. TODAY'S BEHAVIOUR. A switch that defaults to a
     drafter's reading is that drafter taking the tax position while appearing
     not to, which is worse than not building the switch at all.

     WHICH WAY EACH SWITCH MOVES MONEY IS WRITTEN ON ITS OWN "ON =>" LINE
     BELOW, AND THOSE LINES ARE THE COUNT. Until 13 September 2026 this
     sentence said nine of the twelve make claims bigger, which stopped being
     true when Phase 129 added five switches, so it now names the exceptions
     instead of carrying a number. Read off the ON => lines on 13 September
     2026 (Phase 129a): every switch not named here makes a claim BIGGER;
     trade_not_s35 makes it bigger ON A DIFFERENT BASIS;
     s187a_needs_entitled_owner REMOVES FALSE NEGATIVES; grant_after_ceilings
     and self_contained_flats_stop can only make a claim SMALLER; and
     scottish_rate_from_main_home and lease_premium_not_item9 move it EITHER
     WAY. Whoever adds a switch that is an exception adds it to this list.
     The claim-increasing ones are precisely why none of them may default to
     on: a switch that both increases a client's claim and turns itself on is
     an unreviewed tax position in production.

   HOW TO USE IT
     When the adviser answers a question, flip ONE switch here to true. No
     other file is touched. Both branches are already implemented, both are
     already tested, and the wording the client sees changes with the number —
     a corrected figure under wording that contradicts it is not a fix.

     Do NOT couple two switches because the defects look related. F-3 and
     F-10 both concern contributions and have different answers.

   EVERY SWITCH IS TESTED BOTH WAYS in caprebate-regression.cjs Suite H.
   Branch B (off) asserts today's behaviour and must go on passing forever.
   Branch A (on) asserts the corrected behaviour, lifted with the switch
   forced true. If you flip one here, the Suite H branch-B assertion for it
   will fail — that failure is the harness telling you a tax position has
   been taken, and it should be answered by updating the harness deliberately,
   never by muting it.

   The human-readable version of this table — which way the money moves, which
   question answers it, what the client is told — is the Phase 51 switch table
   attached to the CTA pack item 12830043701.
   --------------------------------------------------------------------------- */
/* RE-CONFIRMED 1 September 2026 (Phase 63). ALL TEN WERE STILL false.
   RE-CONFIRMED AGAIN 7 September 2026 (Phase 96), which added an eleventh and
   left it false with it. ALL ELEVEN WERE false then. Phase 113j added a
   twelfth on 10 September 2026 and left it false too. Phase 129 added five
   more on 12 September 2026 and Phase 129a one more on 13 September 2026,
   every one false. ALL OF THEM ARE false - Suite H, H11, asserts it.

   On 1 Sep Lakhbir answered four of the ten questions these switches wait on,
   and three of the four AGREED with the reading behind the switch. None was
   flipped, and the reason is not caution - it is that the adviser pack opens by
   saying we have deliberately not coded our own claim-increasing readings. Turn
   these on because we agreed with ourselves and that sentence becomes false.

   His answers are recorded in the pack as the company PROVISIONAL POSITION,
   labelled pending the adviser confirmation. They are not confirmations.

   Hardest cases: s185_plus_own_s25 (H1, the largest claim-increasing point we
   have) and specialised_supported_housing / grant_traced_after_dwelling (H5/H8,
   supported living - the sector our risk register calls our highest mis-selling
   exposure). H4 was answered with WHICH DATE, not WHOSE PURCHASE, so it does not
   reach fvr_requires_past_owner_claim at all.

   See the Phase 51 CTA switch table in 01-rulebooks/ (filename keeps the
   legacy prefix by design - Phase 49 four-bucket rule). */
var CB_CTA = {

  /* C-4 — item 12840979279, waits on C-Q6.
     s.185(3): does the buyer's own s.25 building-alteration spend sit ON TOP
     of an elected/disposal-value ceiling, or inside it?
     ON => claims get BIGGER (the ceiling rises by the buyer's own spend). */
  s185_plus_own_s25: false,

  /* D-5 — item 12843022045, waits on D-Q4.
     Urenco widened "expenditure on the provision of" plant. Does installation
     and commissioning spend qualify in its own right, or only through s.25
     tied to a named parent element?
     ON => claims get BIGGER (commissioning spend enters the claim). */
  urenco_provision_of: false,

  /* E-4 — item 12851707697, waits on E-Q2.
     CA11520 accepts specialised supported housing may not be a dwelling-house
     at all. If it is not, the common-parts ceiling has nothing to stand on.
     ON => claims get MUCH BIGGER (the 25% ceiling is lifted entirely). */
  specialised_supported_housing: false,

  /* E-5 — item 12851716860, waits on E-Q6.
     s.15(3) arguably keeps s.35(1) away from a trade or profession. Should a
     manager's or practitioner's flat HELD FOR THE PURPOSES OF THE TRADE be
     stripped out of the base at all?
     ON => claims get BIGGER, and on a different basis (a trade-purpose flat
     stays in; a flat LET to a third party still comes out). */
  trade_not_s35: false,

  /* E-8 — item 12851716705, waits on E-Q4.
     Was a landlord who was themselves barred by s.35 ever "entitled to claim"?
     If not, s.187A does not engage on a purchase from them at all.
     ON => removes FALSE NEGATIVES, and leaves the s.185 ceiling unresolved
     rather than silently uncapped — so it is flagged, not quietly widened.
     NARROWED 14 September 2026 (Phase 132), as the 28 August finding asked:
     fires only where the seller is KNOWN to be barred AND no earlier owner in
     the chain is KNOWN to have been entitled (earlier_entitled_owner "no").
     N4: "not sure" and no answer, on either fact, never fire it. Whether an
     owner entitled only through s.538 is "entitled" is asked with F-Q4 and is
     not decided here. */
  s187a_needs_entitled_owner: false,

  /* F-3 — item 12852269900, waits on F-Q3.
     A scheme-wide grant percentage is deducted from the whole base and the
     result is then cut to common parts: two reductions for one payment. Can
     an untraced scheme-wide grant be attributed to the claimable areas?
     ON => claims get BIGGER for an UNTRACED grant; a grant actually TRACED to
     the claimable areas still comes off, at its traced rate.
     COUNTED IN CODE 4 October 2026 (Phase 153b, 03-app/caprebate-switch-
     direction.cjs): EITHER WAY - a traced share above the scheme-wide rate
     takes MORE off than today.
     Care homes too since 14 September 2026 (Phase 132): only where
     self-contained units let to residents cut the claim to communal and care
     areas; where that factor is 1 the switch moves nothing. N4 is broken here
     BY DESIGN and recorded, not changed: the relieving branch fires on a traced
     share that is NOT KNOWN, because that is exactly what F-Q3 asks.
     NOT the same question as F-6. Do not share a switch with it. */
  grant_traced_after_dwelling: false,

  /* F-6 — item 12852267228, waits on F-Q1.
     s.537(2)(c) may block a CONNECTED contributor from claiming contribution
     allowances, which would leave the occupier's own spend standing in full
     rather than reduced by s.532.
     ON => claims get BIGGER where the contributor is connected; an
     UNCONNECTED contribution is still deducted.
     NOT the same question as F-3. Do not share a switch with it. */
  connected_contributor_no_reduction: false,

  /* F-10 — item 12852259255, waits on F-Q4.
     s.185(1)(c) and s.187A(1)(c) both exclude plant a past owner held as a
     result of s.538. Where entitlement arose ONLY through a contribution
     allowance, does either cap engage?
     ON => claims get BIGGER (the s.185 cap is carved out).
     Answer this WITH E-Q4: where both carve-outs fire nothing is left holding
     the figure down, and the engine says so in terms. */
  s538_carveout: false,

  /* A-2 — item 12921346993, waits on A-Q8.
     s.187A(6)(b) is a THIRD route to satisfying the fixed value requirement —
     two written statements where the owner in between was never able to claim
     — and it has NO TIME LIMIT. The engine offers only election and tribunal.
     ON => claims get BIGGER (a closed window can still be satisfied), AND TWO
     NEW QUESTIONS ARE ASKED that are not asked today. */
  s187a_6b_statements_route: false,

  /* A-3 — item 12921346994, waits on B-Q4.
     s.187A(5) hangs the fixed value requirement on the past owner having been
     required to bring a disposal value into account. Where they never
     claimed, does the requirement apply at all?
     ON => claims get BIGGER (s.187A switched off on a known "never claimed"),
     AND THE s.187A QUESTION BLOCK IS NOT ASKED in that case.
     Says nothing about the POOLING requirement (R-B1), which is a different
     subsection on different facts and is not switched here. */
  fvr_requires_past_owner_claim: false,

  /* SD-1 - item 12975610449, waits on the stamp-duty question in the adviser
     pack (FOR THE ACCOUNTANT, section A, first entry). ADDED 7 September 2026
     by Phase 96 as the ELEVENTH switch.

     Is the transaction tax paid on an acquisition - SDLT in England and
     Northern Ireland, LTT in Wales, LBTT in Scotland - part of the
     consideration that is apportioned under s.562, or does it sit outside the
     base altogether?
     ON => claims get BIGGER. The base rises by the tax actually paid and the
     apportioned qualifying share rises in the same proportion.

     THE CONTRADICTION THIS SWITCH EXISTS TO SURFACE. DO NOT RESOLVE IT HERE.
     Three things are true at once today and only two of them can stay true:

       1. A competitor's real, published report puts the transaction tax
          INSIDE the apportionable base. That is outside evidence of market
          practice, not an opinion of ours.
       2. THIS ENGINE DOES NOT. The base is the price the client typed at the
          "how much was the purchase price or spend" question and nothing
          else. Nothing anywhere adds an acquisition cost to it.
       3. OUR OWN CLIENT-FACING TEXT ALREADY SAYS ACQUISITION COSTS ARE
          ADDED. CB_JURIS pushes this assumption for every client outside
          England: "<nation> - acquisition costs added to the base under
          s.562 are LTT / LBTT, not SDLT". A client in Wales or Scotland
          reads that sentence today, and it describes an engine we have not
          built.

     WHICHEVER WAY THE ADVISER ANSWERS, ONE OF THOSE HAS TO CHANGE.
       Answer YES  -> (2) is wrong. Flip this switch, and the CB_JURIS
                      sentence becomes true for the first time.
       Answer NO   -> (3) is wrong. This switch stays off AND the CB_JURIS
                      assumption must be withdrawn or reworded, because it is
                      telling clients about a treatment the engine refuses.
     A close that does only its own half leaves the other half wrong. Say so
     on the board item when it is answered.

     The amount is an INPUT, never computed - see CB_ACQ below, and the
     question CB_CTAQ adds for it, which is invisible while this is false. */
  transaction_tax_in_base: false,

  /* GC-1 - item 13014647417, waits on the grant-and-ceiling question in the
     adviser pack (FOR THE ACCOUNTANT, section A, beside ACC-A8). ADDED 10 September
     2026 by Phase 113j as the TWELFTH switch.

     A purchase is grant-funded AND capped - at an earlier owner's disposal
     value (s.185), at an election's figure, or by s.187A. Does the grant come
     off the SPEND before the ceiling is applied, or off the capped FIGURE after
     it? Today it comes off the spend first, so while the reduced spend still
     sits above the ceiling, the grant changes nothing.
     ON => claims get SMALLER, and only where a ceiling binds. A £2m care home
     with a 40% grant and a £120,000 disposal value: £120,000 with this off,
     £72,000 with it on. THE ONLY SWITCH HERE THAT CAN ONLY TAKE MONEY OFF A
     CLIENT. It defaults to off for the reason at the top of this table - that
     is today's behaviour - and not because today's order is the safer one. It
     is the more favourable one, and nobody has confirmed it.

     Needs NO new question. It keys off grant_fraction, which every sector
     already asks, so like F-3 it would move a live figure the moment it flipped.
     Applied the same way in all five sectors: Stage 1 leaves the spend whole,
     and __takeGrantLate takes the grant's share off after the ceilings and
     before the C-4 and D-5 add-ons. In supported living it COMBINES with F-3
     rather than competing with it - F-3 decides HOW MUCH of the grant comes off,
     this decides WHEN; see that sector's Stage 1. GP's arithmetic takes it and
     GP's grant wording is deliberately untouched. The client is told through a
     SWITCHED-position flag, raised only where a ceiling actually bound.
     WHOEVER FLIPS IT re-reads Suite V limb (4) first: the one shared grant
     sentence, "grant-funded spend removed (N%)", was settled against today's
     order, and on this one the rate comes off the capped figure instead. */
  grant_after_ceilings: false,

  /* ===== ADDED 12 SEPTEMBER 2026 BY PHASE 129: FIVE MORE, ALL false =====
     Two kinds. LF-1 and RH-1 are new readings, built before anyone answered,
     exactly like the twelve above. FL-1, LG-1 and CL-1 are different, and the
     difference matters to whoever flips one: each is a reading that ALREADY
     SHIPPED behind no switch - disclosed in FOR THE ACCOUNTANT as ACC-D2, ACC-D3.1
     and ACC-D3.2 - so false is today's live behaviour and TRUE IS THE OTHER
     READING. Until now rejecting one of those three meant reverting code; now
     it is one line, like every other answer on this table. */

  /* LF-1 - item 12975610449, the SECOND HALF of the stamp-duty question in the
     adviser pack (FOR THE ACCOUNTANT, ACC-A1): do legal and other incidental
     acquisition costs follow the transaction tax into the s.562 base?
     ON => claims get BIGGER, by the figure the client states for costs
     directly attributable to acquiring the property. Never estimated; an
     unstated figure adds nothing. Independent of transaction_tax_in_base:
     either can ship alone. CB_ACQ carries both, CB_CTAQ asks for the amount. */
  legal_fees_in_base: false,

  /* FL-1 - the flats reading, FOR THE ACCOUNTANT ACC-D2 (disclosed on item
     12851910641). Since the E-1/E-2 fix of 26 August 2026 a supported-living
     building of SEVERAL SELF-CONTAINED HOMES proceeds to a common-parts claim
     and only a genuinely single home stops. It rests on our reading of
     CA11520 and is the one claim-increasing change shipped without a gate.
     ON => the pre-26-August reading: several self-contained homes stop at the
     same reasoned negative as a single dwelling. Claims get SMALLER. */
  self_contained_flats_stop: false,

  /* LG-1 - the shared-lounge reading, FOR THE ACCOUNTANT ACC-D3.1. Since 20 August
     2026 a shared lounge or kitchen in a scheme of self-contained homes is
     excluded as part of the residents' homes, and the client is told so.
     ON => in a scheme of SELF-CONTAINED homes only, a shared lounge or kitchen
     outside those homes counts as a common part: it is offered in the list of
     common spaces, it can by itself carry a scheme past the "no common parts"
     negative, and the wording changes with it. Claims get BIGGER. Where the
     residents' own rooms lack full facilities the shared rooms stay part of
     their homes either way (Hora Tevfik) - that position is not switched.
     NOT the same question as E-4 (specialised_supported_housing), which takes
     the whole scheme outside the restriction; answering one answers nothing
     about the other. */
  shared_lounge_claimable: false,

  /* CL-1 - the purchase clock, FOR THE ACCOUNTANT ACC-D3.2 (Rulebook A, item
     12830061109; defect A-1 shipped at Phase 50). Today, for s.196 items 1
     and 9, the two-year period runs from the acquisition by the purchaser FROM
     THE PAST OWNER - an intervening owner's purchase where there was one - and
     is not determinable while that is unknown (s.187A(9)(a); CA26480).
     ON => HMRC's CA26478 gloss: the period runs from OUR CLIENT's own
     acquisition whoever sat in between. Claims get BIGGER (a window that had
     closed before the client arrived is reported open). The client's own date
     must still be KNOWN - an unknown date opens nothing on either reading. */
  fvr_clock_from_client_purchase: false,

  /* RH-1 - item 12889350666, Rulebook I Addendum 1 section 6. Whether an
     individual is a Scottish taxpayer turns on where their MAIN HOME is, not
     where the property is; today the unincorporated rate key is read off the
     property's nation, a proxy that is wrong for a Scottish resident owning an
     English property and the other way round.
     ON => a question captures the main-home nation of the person taxed, and
     the rate key follows it where it is KNOWN. Where it is not known - never
     asked, not sure, or partners in different nations - the property proxy
     stays and the client is told it is a proxy. Moves the rate band, not the
     entitlement; neither direction is guaranteed. */
  scottish_rate_from_main_home: false,

  /* ===== ADDED 13 SEPTEMBER 2026 BY PHASE 129a: ONE MORE, false ===== */

  /* I9-1 - item 13033203928, waits on the item-9 question in CAPREBATE
     QUESTIONS, section two, under "Formal elections between buyer and
     seller": when a landlord grants a new lease for a premium and no joint
     s.183 election is made, which item of the s.196 Table applies - and is a
     s.198 election available at all?
     The s.196 Table (legislation.gov.uk, read 12 and 13 September 2026) has
     item 9 as "Permanent discontinuance of the qualifying activity followed
     by the sale of the qualifying interest", and s.198(1) reaches only items
     1 and 9 - both sales. Today the engine reads a lease premium with no s.183
     election as item 9, from CA26800's lease sentence, which names no Table
     item. OFF IS THAT READING, and it stays until the adviser answers.
     ON => on those facts no Table item is taken as established, in both places
     the engine derives one: the past owner's grant goes to the UNKNOWN track
     with a capture step naming the tax adviser (CB_S187A.disposalItem), and a
     s.198 election on the client's own lease is "not established" rather than
     available (CB_ELECTION.section). Money moves EITHER WAY: an open
     fixed-value window becomes unresolved with the bottom of the range at nil
     (smaller); an election document made under s.199 on those facts is no
     longer called wrong-section, so it is sized on its face instead of being
     sent to be remade or left unresolved (either way). The unknown-election
     flags follow the switch, so the words and the reading cannot disagree.
     A "not sure" and an absent election position are unknown on both
     readings (N4). */
  lease_premium_not_item9: false,

  /* ===== ADDED 13 SEPTEMBER 2026 BY PHASE 129b: ONE MORE, false ===== */

  /* AW-1 - item 13034238993, waits on "When the money was spent after the
     accounting year end a client gives us, can we roll that year end forward
     to find the return the claim belongs in?" in CAPREBATE QUESTIONS, section
     two, among the questions that change money.
     Rulebook A v2, section 4, settles WHICH return: the annual investment
     allowance and first-year allowances are made for the chargeable period in
     which the expenditure is incurred, so the amendment window is that
     period's. CB_CASH.deriveAmendmentWindow finds the period by rolling the
     year end given to the first year end on or after the completion date, and
     uses it wherever it ends BEFORE the year end given - which can only close
     a window, never open one; OFF IS THE OLD READING FOR THE OTHER CASE: where the money was
     spent after the year end given, the year end given still decides.
     ON => the rolled-forward year decides there too, which can open a window
     the year end given had closed. Money moves UP only: a refund route (W1)
     where there was writing-down (W2), a closed sale (W3) or no route. It
     rests on the client's year end having stayed the same through years they
     have not told us about, which is what the question asks. A missing or
     unreadable completion date leaves the year end given on both readings. */
  window_from_later_spend_period: false,

  /* ===== ADDED 14 SEPTEMBER 2026 BY PHASE 132: FOUR MORE, false ===== */

  /* S33-1 - Rulebook G finding G-14, waits on G-Q3 ("Are you content for the
     engine to apply the s.33B(4) rolling 12-month aggregation across all works,
     including works the client's accountant has already deducted as repairs,
     and to flag the resulting need for adjusting assessments under s.33B(5)?")
     and G-Q4 ("How should we estimate the cost of replacing an integral feature
     for the s.33B 50 per cent test where no full replacement quotation exists?").
     CAA 2001 s.33B, verified on legislation.gov.uk 14 September 2026: spend on
     an integral feature (s.33A(5)) of more than half the cost of replacing it at
     the time is a replacement (s.33B(2)); spend that is not, together with
     further spend on the same feature in the 12 months beginning with it, is
     too where the total is more than half the replacement cost at the date of
     the FIRST spend (s.33B(3) and (4)). CB_S33B.assess works it out; nothing
     reads it while this is off.
     ON => claims get BIGGER: the caught spend is added to special-rate
     qualifying expenditure in all five flows, and a s.33B(5) adjustment is
     flagged wherever it was, or may have been, deducted as a repair.
     N4: a replacement cost not known for a date lets no window measured from
     that date pass; a spend with no known date or amount is left out; later
     work not known to be on the same system is never aggregated; "not sure"
     and no answer are the same throughout. */
  s33b_aggregation: false,

  /* AC-1 - Rulebook I section 6.1 and rule 5, waits on I-Q3 ("Corporation tax
     marginal relief needs an associated company count. Mandatory intake field,
     or a stated assumption with a caveat?").
     CTA 2010 s.18D, verified 14 September 2026: the lower and upper limits of
     GBP 50,000 and GBP 250,000 are divided by one plus the number of associated
     companies, and proportionately reduced for a period of under 12 months
     (s.18D(4)); s.18B marginal relief is F x (U - A) x N/A. With both the count
     and the taxable profits known, CB_RATES.companyRange values the allowance at
     the tax it actually takes off, [CT(P) - CT(P - X)] / X, instead of the
     19% to 26.5% range. OFF: MARGINAL_RATE.company, unchanged.
     ON => money moves EITHER WAY: a company whose profits sit in the marginal
     band stays at 26.5% at the top and rises to it at the bottom; one below the
     lower limit falls to 19%; one above the upper limit falls to 25%.
     N4: an unknown count is NEVER read as none. Reading 0 raises both limits,
     which moves a GBP 40,000-profit company with one associate from 26.5% to
     19% and a GBP 200,000 one with one associate from 25% to 26.5% - either
     direction, so no default is safe. A count without profits, or profits
     without a count, leaves the range exactly as shipped. */
  ct_rate_from_associated_companies: false,

  /* TP-1 - Rulebook I section 6.2 and finding I-12, waits on I-Q2 ("Do you
     want the engine to model the 60 per cent income tax band between GBP 100,000
     and GBP 125,140 explicitly in benefit figures, or to present a conservative
     45 per cent and treat the excess as upside?").
     ITA 2007 s.35(2), verified 14 September 2026: above GBP 100,000 of adjusted
     net income the personal allowance is reduced by one half of the excess, so
     the 40% band is taxed at an effective 60% up to GBP 125,140 (67.5% on the
     Scottish advanced rate from 2024-25). OFF: the top of the range is QE x 45%
     (48% Scotland), as shipped.
     ON => money moves EITHER WAY, and only where the taxpayer is KNOWN to be in
     the band: the first GBP 25,140 of allowances at the effective rate and the
     rest at the rate immediately below the band. Up to GBP 100,560 of
     allowances that is more than 45%; above it, less.
     N4: "not sure", "partners differ" and no answer all keep the shipped top of
     the range and the shipped sentence, never 60%. */
  income_tax_taper_band: false,

  /* AW-2 - the partnership question PT-Q1 ("Where a partnership has both
     individual and corporate members, does s.12ABA(4)(b) apply to the whole
     return?"), Tax Implication Summary PARTNERSHIP variant section 4.2.
     TMA 1970 s.12ABA(4)(b) with s.12AA(5B), verified 14 September 2026: a
     partnership that includes a company files on the first anniversary of the
     end of the period, and s.12ABA(2) gives twelve months after that to amend -
     the company's own 24 months. CB_CASH.deriveAmendmentWindow applies it LIVE
     wherever it is EARLIER than the individual date (period ends 6 April to
     30 January), which can only ever close a window; OFF IS THE OLD READING FOR
     THE OTHER CASE: where the company date is LATER (period ends 1 February to
     5 April, the usual GP year end among them), the individual date still decides.
     ON => the company date decides there too, which opens windows the
     individual date had closed. Money moves UP only.
     N4: only a KNOWN company partner reaches either date; an unknown one is
     open only if open on both dates and closed only if closed on both. */
  window_company_member_date: false,

  /* ===== ADDED 14 SEPTEMBER 2026 BY PHASE 132, SECOND BUILDER: ONE MORE, false ===== */

  /* SL-C1 - item 12852267228 ("A contribution from a connected landlord"),
     with check item 12927221788, which found supported living's missing
     landlord-contribution deduction to be "gap, not deliberate". Waits on the
     tax adviser's reading of where a landlord's contribution comes off against
     the common-parts ceiling. NO QUESTION IS YET WRITTEN FOR IT: Rulebook F's
     F-Q1 to F-Q9 do not ask it, and F-Q3 asks the same order only for a grant.
     The other four sectors take a landlord's contribution off the spend (s.532,
     F-7). Supported living has never asked for one, so its figure is gross of
     any contribution.
     ON => claims get SMALLER: the flow asks whether the landlord contributed and
     what share, and that share comes off the spend before the common-parts cut,
     where the care-homes strip takes it. It only ever takes money off, so it
     could ship live; it stays off because it adds two questions and its order
     against the common-parts ceiling is unanswered.
     N4: only a KNOWN share is deducted. "Not sure" and no answer deduct nothing,
     and "not sure" is flagged as NOT assumed nil. F-6 is not asked in this
     sector, so a connected contributor is not exempted here. */
  sl_landlord_contribution: false,

  /* ===== ADDED 4 OCTOBER 2026 BY PHASE 153a: ONE MORE, false ===== */

  /* F-15's remainder - item 12852269899 (Done, "remainder documented as
     future work"), Rulebook F section 5 (".traced_elements[] - the field the
     whole module turns on") and F3 ("trace it to cost elements; do not
     pro-rate yet"). Waits on the tax adviser: does a grant whose papers name
     the items it paid for reduce ONLY those items' qualifying spend?
     THIS ESTIMATE NEVER READS IT. The public estimate holds no item-by-item
     spend, so every grant here is untraced and keeps the grant_fraction route
     whichever way this sits - Suite H, H24, asserts that in all five sectors.
     It is read by the back end's survey pack (09-app/backend/src/modules/
     survey/pack-grants.ts, chapter 15), where each line is a row of the fixture list
     and a grant on the claim record can name the rows it paid for.
     ON => a grant matched to named fixture-list rows comes off only those
     rows' qualifying spend (and their pool); a grant not matched to rows
     keeps the equal share. EITHER WAY: a grant that paid for qualifying items
     takes more off than an equal share would; one that paid only for items
     that never qualify (walls, the flats) takes nothing off (Word question 79).
     N4: a grant matched only in words, or not at all, is UNTRACED - never
     taken as having paid for nothing. An amount not known gives no total. */
  grant_traced_to_elements: false,

  /* ===== ADDED 4 OCTOBER 2026 BY PHASE 153b: FOUR MORE, false =====
     Built on our own recommendation from the 29 September question review, for
     the accountant (or a tax adviser they name) to check (Lakhbir, 29 Sep 2026:
     "anything you need signing off we build it, we then ask ... if its
     viable"). Each waits on its Word question, and each is off. */

  /* EL-U1 - Rulebook C row E-B5 and open question 2, Word question 95 ("Does
     a missing tax reference make an election invalid, or can it be fixed?").
     s.201(3)(f) asks for both parties' tax references. Today a document
     without them is not an election: inside the two-year window the client is
     told to remake it, and once the window has CLOSED the fixtures are nil.
     ON => where the tax references are the ONLY thing missing and the window
     is KNOWN to have closed, the election stands as made, and is flagged as a
     fixable slip to be put right with HMRC. Claims get BIGGER (nil becomes the
     elected figure). Inside the window, and where the window is not known,
     nothing changes: remaking it is still the advice, and an unknown window
     never relieves (N4). Anything else missing still fails it. */
  election_missing_utr_fixable: false,

  /* EL-W1 - Rulebook C row E-B9 and open question 3, Word question 96 ("Is
     an election made under the wrong section of the law still valid?").
     Today a complete election labelled with the wrong section (s.198 for
     s.199, or the other way) is sent to be remade inside the window and left
     unresolved, with the bottom of the range at nil, outside it.
     ON => where the window is KNOWN to have closed, an election that meets
     every rule of the section these facts require is read under that section
     and the label is treated as a slip. Money moves EITHER WAY: the bottom of
     the range rises from nil to the elected figure, and the top comes down to
     it, because a valid election caps the fixtures it covers (counted by
     03-app/caprebate-switch-direction.cjs). Inside the window, and where it is not
     known, nothing changes (N4). It is the same six content checks either way
     (s.201), so "meets every rule of the correct section" is the checklist
     passing with the correct section identified. */
  election_wrong_section_accepted: false,

  /* EL-C2 - Rulebook C row E-C2 and open question 5, Word question 98 ("What
     happens if an election sets too high a value from the start?").
     s.198(3): the amount fixed may not exceed the smaller of what the seller
     could bring in as a disposal value - never more than their own cost of
     the fixtures (s.62) - and the price paid. The law says what happens when
     that maximum falls LATER (s.200); it is silent on a figure too high from
     the start. Today the claim is capped at the figure the election states.
     ON => that figure is cut down to the most the law allows: the seller's own
     cost of the fixtures where it is KNOWN, and the price paid where it is
     KNOWN, whichever is lower, and the client is told. Claims get SMALLER
     (or stay the same). N4: a limit that is not known cuts nothing and is
     flagged as not checked; it is never read as nil. A new question asks the
     seller's cost, and only with this on. */
  election_value_cut_to_lawful_max: false,

  /* SL-R34 - Rulebook F row F-R34 and open question 2, Word question 108 ("Is
     a private social housing provider a public body for tax relief rules?").
     Money from a public body always comes off a claim (s.532); a private
     payment that got the payer no tax relief can stay in. The supported-living
     funding question today offers only a grant or public subsidy and a private
     payment, so a housing association's money is usually taken off like a
     grant.
     ON => the question also offers "A housing association or registered
     provider". It is treated as NOT a public body unless that provider itself
     is one, so its share is not taken off - and a flag says to confirm that
     it got no tax relief on the payment. Claims get BIGGER. Off, the answer is
     not offered and nothing changes. */
  registered_provider_not_public_body: false
};


/* ---------------------------------------------------------------------------
   CB_CTAQ — the questions the switched branches need.

   A switch nobody can feed is a switch that does nothing. Eight of the ten
   Phase 51 branches turn on a FACT THE CLIENT IS NOT CURRENTLY ASKED FOR, so
   flipping the switch without these would leave a branch that can never fire
   and a reviewer concluding the build had failed. (The other two, A-2 and A-3,
   change the s.187A question set itself and are built inside CB_S187A.)

   EVERY QUESTION HERE IS INVISIBLE WHILE ITS SWITCH IS OFF. showIf reads
   CB_CTA first, so with the shipped defaults the client flow is unchanged,
   question for question — which is what the Suite H branch-B assertions check.

   Defined once and spread into all five sector flows, on the pattern
   CB_S187A.questions already set. Group placement follows the caller's history
   group; when a switch actually goes live, whoever ships it should move the
   question into whichever group of that sector's flow reads best.
   --------------------------------------------------------------------------- */
var CB_CTAQ = (function(){

  function isPurchase(s){ return !!(s && s.trigger && s.trigger.indexOf("purchase") !== -1); }

  function questions(cfg){
    var p = cfg.prefix, g = cfg.group, sector = cfg.sector;
    var flag = cfg.flag || function(){};
    var Q = [];

    /* D-5 — switch CB_CTA.urenco_provision_of (item 12843022045, D-Q4). */
    Q.push({id:p+"51prov", group:g, type:"currency", optional:true,
      ask:"Of that spend, how much went on getting the equipment installed, wired and commissioned rather than on the equipment itself?",
      help:"The electrician’s and commissioning engineer’s invoices — the work of getting the plant in, connected, tested and running. An approximate figure is fine. Leave it blank if you don’t know or if it is already inside the figure above.",
      showIf:function(s){ return CB_CTA.urenco_provision_of; },
      onSet:function(s,v){ s.provision_of_expenditure = (typeof v === "number" && v > 0) ? v : null; }});

    /* E-4 — switch CB_CTA.specialised_supported_housing (12851707697, E-Q2). */
    if(sector === "supported_living")
      Q.push({id:p+"51ssh", group:g, type:"single",
        ask:"Do the people living here receive personal care on site as part of the scheme itself?",
        help:"There is a real difference between a scheme where care is built in and delivered on site, and homes that are simply let to tenants with support visiting them. It changes how much of the building can be claimed, so it is worth being precise — and it has to be evidenced from the care model, not just stated.",
        opts:[["yes","Yes — personal care is provided on site as part of the scheme"],
              ["no","No — people rent a home here and any support comes to them"],
              ["unsure","Not sure"]],
        showIf:function(s){ return CB_CTA.specialised_supported_housing; },
        onSet:function(s,v){ s.specialised_supported_housing = (v === "unsure") ? null : v;
          if(v === "yes") flag(s,"SPECIALISED SUPPORTED HOUSING CLAIMED (E-4) — evidence the care model: registration, the care contract, and what is actually delivered on site. The whole-scheme basis stands or falls on it."); }});

    /* E-5 — switch CB_CTA.trade_not_s35 (12851716860, E-Q6). */
    if(sector === "dental" || sector === "gp" || sector === "private_hospital")
      Q.push({id:p+"51resp", group:g, type:"single",
        ask:"What is the residential part used for?",
        help:"Whether a flat is used by the practice itself or let to someone else changes how it is treated. Accommodation for a practitioner or for staff, held for the purposes of the practice, is a different thing from a flat let out as an investment.",
        opts:[["trade_purpose","It is used by the practice — practitioner or staff accommodation"],
              ["let","It is let to someone else"],
              ["unsure","Not sure"]],
        showIf:function(s){ return CB_CTA.trade_not_s35 && s.dwelling_setting === "mixed" &&
                                   !(sector === "private_hospital" && s.resi_use !== undefined); },   /* H6a (Phase 132) already asked it */
        onSet:function(s,v){ s.residential_purpose = (v === "unsure") ? null : v;
          if(v === "unsure") flag(s,"Why the residential part is there has not been established — it decides whether it comes out of the figure at all. Treated as coming out until it is (E-5)."); }});

    /* F-6 — switch CB_CTA.connected_contributor_no_reduction (12852267228, F-Q1). */
    if(sector !== "supported_living")
      Q.push({id:p+"51conn", group:g, type:"single",
        ask:"Is whoever contributed towards the fit-out connected to you — the same group, a family member, your own pension scheme, or a company you control?",
        help:"This matters because a connected contributor is barred from claiming allowances on the money they put in, and where that is so the spend may stay yours in full rather than being taken off your figure. Both sides cannot claim the same pound.",
        opts:[["yes","Yes — they are connected to me or my business"],
              ["no","No — they are an unconnected third party"],
              ["unsure","Not sure"]],
        showIf:function(s){ return CB_CTA.connected_contributor_no_reduction &&
                                   (s.landlord_contrib_fraction || 0) > 0; },
        onSet:function(s,v){ s.contributor_connected = (v === "unsure") ? null : v;
          if(v === "yes") flag(s,"CONNECTED CONTRIBUTOR (F-6) — the connection must be evidenced, and confirmation obtained that the contributor is not themselves claiming contribution allowances on the same spend."); }});

    /* SL-C1 — switch CB_CTA.sl_landlord_contribution (item 12852267228; check
       item 12927221788). Phase 132, 14 September 2026. The care-homes pair Q4c
       and Q4cv, asked of supported living only while the switch is on. */
    if(sector === "supported_living"){
      Q.push({id:p+"51slc", group:g, type:"single",
        ask:"Did the landlord, or anyone connected with them, contribute towards the cost of the works?",
        help:"A contribution from a landlord reduces the spend that can be claimed by that amount — the landlord may be able to claim on it separately. We need a figure, not just a note, or the estimate goes out without a deduction that applies.",
        opts:[["no","No"],["yes","Yes"],["unsure","Not sure"]],
        showIf:function(s){ return CB_CTA.sl_landlord_contribution === true; },
        onSet:function(s,v){ s.landlord_contrib_answer = v;
          if(v === "unsure") flag(s,"Landlord contribution unconfirmed (SL-C1) — NOT assumed nil. A contribution would reduce the claimable base, so this needs confirming before the figure is relied on."); }});
      Q.push({id:p+"51slcv", group:g, type:"percent",
        ask:"Roughly what share of the works did the landlord contribute?",
        help:"An approximate percentage is fine. It is taken off the spend before the share for the communal parts is worked out, the same way a grant is.",
        showIf:function(s){ return CB_CTA.sl_landlord_contribution === true && s.landlord_contrib_answer === "yes"; },
        onSet:function(s,v){ s.landlord_contrib_fraction = (typeof v === "number" && isFinite(v)) ? Math.min(1, Math.max(0, v/100)) : 0; }});
      /* PHASE 153b, 4 October 2026 (Word question 86, "In supported living,
         does a landlord's payment come off before or after the shared-areas
         share?"). Same switch. Our recommendation: the payment comes off the
         spend first, spread evenly - unless it was tied to a part, and a
         payment tied to the shared parts comes straight off the shared-parts
         share. Only a KNOWN "yes" ties it; "no", "not sure" and no answer keep
         the even spread, and "not sure" is flagged, because a tied payment can
         take much more off (N4: the lower reading is never assumed away). */
      Q.push({id:p+"51slcp", group:g, type:"single",
        ask:"Did the landlord's payment pay for the shared parts of the building — the corridors, lift, staff areas and the landlord's services?",
        help:"If the payment was for the shared parts, it comes straight off the shared parts, which is the part you can claim. If it was towards the works in general, it is spread across the whole spend first.",
        opts:[["yes","Yes — it paid for the shared parts"],["no","No — it was towards the works in general"],["unsure","Not sure"]],
        showIf:function(s){ return CB_CTA.sl_landlord_contribution === true && s.landlord_contrib_answer === "yes"; },
        onSet:function(s,v){ s.landlord_contrib_shared_parts = (v === "yes") ? true : (v === "no" ? false : null);
          if(v === "unsure") flag(s,"Landlord payment not known to be for the works in general (SL-C1, Word question 86) — it has been spread across the whole spend. If it paid for the shared parts it comes straight off them and can take much more off the claim, so this needs confirming before the figure is relied on."); }});
    }

    /* F-3 — switch CB_CTA.grant_traced_after_dwelling (12852269900, F-Q3).
       PHASE 132, 14 September 2026: care homes too, but only where
       self-contained units are let to residents — the one care-home case whose
       claim is cut to communal and care areas. Elsewhere the factor is 1 and
       there is no second reduction to ask about. */
    if(sector === "supported_living" || sector === "care_homes")
      Q.push({id:p+"51gtr", group:g, type:"percent", optional:true,
        ask: sector === "care_homes"
          ? "Of the grant funding, what share was against the communal and care areas, rather than the residents’ own self-contained units?"
          : "Of the grant funding, what share was against the communal parts — circulation, the lift, staff areas, the landlord’s services?",
        help:"The funder’s cost schedule usually shows this. If the grant was given across the whole scheme with no breakdown, leave it blank — we will say so rather than guess, because guessing here takes money off your claim twice.",
        showIf:function(s){ return CB_CTA.grant_traced_after_dwelling && (s.grant_fraction || 0) > 0 &&
                                   (sector !== "care_homes" || (s.activity === "letting" && s.dwelling_setting === "self_contained")); },
        onSet:function(s,v){ s.grant_traced_fraction = (typeof v === "number")
                               ? Math.min(1, Math.max(0, v/100)) : null; }});

    /* E-8 — switch CB_CTA.s187a_needs_entitled_owner (12851716705, E-Q4).
       PHASE 153b, 4 October 2026 (Word question 73): THE EXTRA QUESTION IS GONE.
       Until today, with the switch on, a second question (x51barred) asked
       "Was the seller someone who could never have claimed ...?" after the
       client had already told us who the seller was. Lakhbir: "Do not ask
       anything, Just find out who they purchased the property off". The seller
       question (x12, "Who did you buy the property from?" / "What was the
       previous owner?") already records the fact E-8 reads: "A private landlord
       who let it out as homes" sets prior_owner_s35_barred, every other answer
       leaves it unset, and "Not sure" leaves it unset too (N4). So the switch
       now reads that answer and nothing else, and the evidence flag the extra
       question raised is raised by the seller question instead, only while the
       switch is on (see place() below). Answering the extra question could also
       overwrite the seller answer's fact; with it gone it cannot. */

    /* E-8 NARROWING — PHASE 132, 14 September 2026, RETIRED BY PHASE 132i ON 16
       September 2026. Phase 132 asked the earlier-owner question a second time
       here (x51eeo), because x12b came BEFORE the seller question in four flows
       and read a fact only this block set. That was a question reading an answer
       given after it: walked forward twice, x12b showed on the second pass and
       not the first. place() below now puts x51barred straight before x12b, so
       x12b itself asks it on a barred seller, and x51eeo had nothing left to ask. */

    /* F-10 — switch CB_CTA.s538_carveout (12852259255, F-Q4). */
    Q.push({id:p+"51route", group:g, type:"single",
      ask:"How did that earlier owner come to have allowances on these fixtures — did they pay for them, or did somebody contribute towards the cost?",
      help:"A grant, a landlord’s contribution or an NHS payment towards the cost gives a different kind of entitlement from buying or installing the fixtures yourself, and it may not limit your claim in the same way. The conveyancing file or the funding paperwork usually shows it.",
      opts:[["own_spend","They paid for them themselves"],
            ["contribution_only","Somebody contributed towards the cost — a grant, a landlord, an NHS body"],
            ["unsure","Not sure"]],
      showIf:function(s){ return CB_CTA.s538_carveout && isPurchase(s) &&
                                 (s.earlier_entitled_owner === "yes" || s.prior_owner_claimed === "yes"); },
      onSet:function(s,v){ s.past_owner_entitlement_route = (v === "unsure") ? null : v;
        if(v === "contribution_only") flag(s,"PAST OWNER ENTITLED BY CONTRIBUTION ONLY (F-10) — evidence the funding route. This removes the s.185 and s.187A ceilings, and where it fires alongside E-8 nothing is left holding the figure down."); }});

    /* C-4 — switch CB_CTA.s185_plus_own_s25 (12840979279, C-Q6). Phase 132c,
       15 September 2026. CB_S25.additionToCap reads s25_alterations_expenditure
       and until today no question set it, so the "+ I" reading could not fire
       from the flow even with its switch on. Asked only where a ceiling can bite:
       a purchase with a past owner's claim KNOWN. "Not sure" about that claim
       does not open it - the uplift sits on top of a cap, and a cap that is not
       known to apply has nothing to sit on. A blank, a 0 and anything that is
       not a figure delete the fact, so additionToCap returns 0: the cap stays
       where the document put it, the non-relieving side (N4). All five flows. */
    Q.push({id:p+"51s25", group:g, type:"currency", optional:true,
      ask:"Since you bought the property, how much have you spent on building work needed to install equipment — cutting chases, forming openings, builder’s work to fit it in — not counting the equipment itself?",
      help:"This is building work you paid for yourself so that equipment could go in, not work the seller did. It is on your builder’s invoices. A round figure is fine. If you are not sure, or there was no such work, leave it blank and nothing will be added.",
      showIf:function(s){ return CB_CTA.s185_plus_own_s25 && isPurchase(s) && s.prior_owner_claimed === "yes"; },
      onSet:function(s,v){ if(typeof v === "number" && isFinite(v) && v > 0) s.s25_alterations_expenditure = v;
                           else delete s.s25_alterations_expenditure; }});

    /* SD-1 — switch CB_CTA.transaction_tax_in_base (item 12975610449).
       DELIBERATELY NATION-NEUTRAL IN THE ASK. q.ask is a static string built
       when this array is constructed, which is long before the client has
       said which part of the UK the property is in - so it cannot carry
       CB_JURIS.transactionTax(s.nation) and a hard-coded "SDLT" would be
       wrong in Wales and in Scotland. All four names are given and the client
       picks their own. The nation-specific name DOES appear where it can be
       resolved: in the assumption and the flag CB_ACQ writes, both generated
       after s.nation is captured. */
    Q.push({id:p+"51txtax", group:g, type:"currency",
      ask:"How much transaction tax did you pay when you bought the property — Stamp Duty Land Tax in England or Northern Ireland, Land Transaction Tax in Wales, or Land and Buildings Transaction Tax in Scotland?",
      help:"It is on the return your solicitor filed at completion, and on the completion statement they sent you at the same time. A round figure is fine. If you did not buy the property — you built, refurbished or fitted out instead — this does not apply to you and you will not be asked it.",
      showIf:function(s){ return CB_CTA.transaction_tax_in_base && isPurchase(s); },
      onSet:function(s,v){ s.transaction_tax_paid = (typeof v === "number" && isFinite(v) && v > 0) ? v : 0;
        if(!(s.transaction_tax_paid > 0)) flag(s,"TRANSACTION TAX NOT STATED — the switched treatment adds the acquisition transaction tax to the apportionable base, and no amount was given, so nothing was added. Capture it from the completion statement before relying on the figure."); }});

    /* LF-1 — switch CB_CTA.legal_fees_in_base (item 12975610449, second half).
       Phase 129. It asks for the DIRECTLY ATTRIBUTABLE, CAPITAL costs only,
       because not every cost around a purchase follows it in. */
    Q.push({id:p+"51legal", group:g, type:"currency", optional:true,
      ask:"How much did you pay in legal and other costs directly for acquiring the property — the solicitor’s conveyancing fees, searches and similar — not counting the transaction tax?",
      help:"It is on your solicitor’s completion statement. Only include costs of acquiring the property itself: not finance or mortgage arrangement fees, not costs of setting up the business, and not the tax you were asked about separately. A round figure is fine. If you are not sure, leave it blank and nothing will be added.",
      showIf:function(s){ return CB_CTA.legal_fees_in_base && isPurchase(s); },
      onSet:function(s,v){ s.acquisition_legal_fees_paid = (typeof v === "number" && isFinite(v) && v > 0) ? v : 0;
        if(!(s.acquisition_legal_fees_paid > 0)) flag(s,"ACQUISITION COSTS NOT STATED — the switched treatment adds legal and incidental acquisition costs to the apportionable base, and no amount was given, so nothing was added. Capture them from the completion statement before relying on the figure."); }});

    /* RH-1 — switch CB_CTA.scottish_rate_from_main_home (item 12889350666).
       Phase 129. Asked only of an individual or a partnership: a company's
       rate does not depend on anyone's home. */
    Q.push({id:p+"51home", group:g, type:"single",
      ask:"Where is the main home of the person who pays tax on this business’s profits — or, for a partnership, of each partner?",
      help:"Whether someone pays Scottish income tax depends on where they mainly live, not on where the property is. A Scottish resident who owns an English property pays Scottish rates on it, and the other way round. If partners live in different parts of the UK, say so — each is taxed where they live.",
      opts:[["scotland","Scotland"],
            ["rest_uk","England, Wales or Northern Ireland"],
            ["mixed","Partners live in different parts of the UK"],
            ["unsure","Not sure"]],
      showIf:function(s){ return CB_CTA.scottish_rate_from_main_home && !!s.claimant_type && s.claimant_type !== "company"; },
      onSet:function(s,v){ s.main_home_nation = (v === "scotland" || v === "rest_uk") ? v : null;
        if(v === "mixed" || v === "unsure") flag(s,"MAIN HOME NOT ESTABLISHED FOR THE RATE (RH-1) — the income tax rates used here follow the property's nation as a stand-in, which is wrong wherever the taxpayer lives elsewhere. Establish each taxpayer's main home before relying on the figure."); }});

    /* S33-1 - switch CB_CTA.s33b_aggregation (Rulebook G, G-Q3 and G-Q4).
       Phase 132, 14 September 2026. Two spends on one system, which is what
       the rule needs and what a client can answer; CB_S33B.assess takes any
       number. Every answer that is not known is deleted rather than stored, so
       a "not sure" is exactly a question never asked (N4). */
    var s33On = function(s){ return CB_CTA.s33b_aggregation === true; };
    var s33Feature = function(s){ return s33On(s) && CB_S33B.FEATURES.hasOwnProperty(s.s33b_feature); };
    var s33More = function(s){ return s33Feature(s) && s.s33b_more_work === "yes"; };
    Q.push({id:p+"51s33f", group:g, type:"single",
      ask:"Apart from the spend above, has work been done on one of the building’s systems that was paid for as a repair — the wiring or lighting, the cold water system, the heating, hot water, ventilation or air conditioning, a lift, or external solar shading?",
      help:"Work on one of these systems that costs more than half of what it would cost to replace the whole system — on its own, or added to further work on the same system within twelve months of the first — is treated as replacing it. That is capital, and it can be claimed even where the accounts deducted it as a repair. Only include work that is not already in the figures you have given." +
        (sector === "supported_living" ? " In supported living, only systems serving the parts of the building that are not people’s homes count." : ""),
      opts:[["electrical","The wiring or lighting"],["cold_water","The cold water system"],
            ["heating_ventilation","Heating, hot water, ventilation or air conditioning"],
            ["lift","A lift, escalator or moving walkway"],["solar_shading","External solar shading"],
            ["none","None of these"],["unsure","Not sure"]],
      showIf:s33On,
      onSet:function(s,v){ if(CB_S33B.FEATURES.hasOwnProperty(v)) s.s33b_feature = v; else delete s.s33b_feature; }});
    Q.push({id:p+"51s33d1", group:g, type:"date",
      ask:"When was the first of that work carried out and paid for?",
      help:"The date on the invoice is fine.",
      showIf:s33Feature,
      onSet:function(s,v){ if(typeof v === "string" && v) s.s33b_first_date = v; else delete s.s33b_first_date; }});
    Q.push({id:p+"51s33a1", group:g, type:"currency",
      ask:"What did that first piece of work cost?",
      help:"The invoiced cost, before any grant. A round figure is fine.",
      showIf:s33Feature,
      onSet:function(s,v){ if(typeof v === "number" && isFinite(v) && v > 0) s.s33b_first_amount = v; else delete s.s33b_first_amount; }});
    Q.push({id:p+"51s33rc", group:g, type:"currency", optional:true,
      ask:"Roughly what would it have cost, at the time of that first work, to replace the whole of that system?",
      help:"A contractor’s or surveyor’s estimate for replacing the entire system, not just the part that was worked on. Leave it blank if you do not know — without it the work cannot be tested, and nothing is added.",
      showIf:s33Feature,
      onSet:function(s,v){ if(typeof v === "number" && isFinite(v) && v > 0) s.s33b_replacement_cost = v; else delete s.s33b_replacement_cost; }});
    Q.push({id:p+"51s33more", group:g, type:"single",
      ask:"Was more work done on that system after that first piece?",
      help:"Later work on the same system within twelve months of the first is added to it for this test.",
      opts:[["yes","Yes"],["no","No"],["unsure","Not sure"]],
      showIf:s33Feature,
      onSet:function(s,v){ if(v === "yes" || v === "no") s.s33b_more_work = v; else delete s.s33b_more_work; }});
    Q.push({id:p+"51s33same", group:g, type:"single",
      ask:"Was that later work on the same system — the same wiring, the same heating system, the same lift?",
      help:"Work on a different system is tested on its own, not added to the first.",
      opts:[["yes","Yes — the same system"],["no","No — a different system"],["unsure","Not sure"]],
      showIf:s33More,
      onSet:function(s,v){ if(v === "yes") s.s33b_same_feature = true; else if(v === "no") s.s33b_same_feature = false; else delete s.s33b_same_feature; }});
    Q.push({id:p+"51s33d2", group:g, type:"date",
      ask:"When was the later work carried out and paid for?",
      help:"The date on the invoice is fine.",
      showIf:s33More,
      onSet:function(s,v){ if(typeof v === "string" && v) s.s33b_second_date = v; else delete s.s33b_second_date; }});
    Q.push({id:p+"51s33a2", group:g, type:"currency",
      ask:"What did the later work cost?",
      help:"The invoiced cost, before any grant. A round figure is fine.",
      showIf:s33More,
      onSet:function(s,v){ if(typeof v === "number" && isFinite(v) && v > 0) s.s33b_second_amount = v; else delete s.s33b_second_amount; }});
    Q.push({id:p+"51s33rep", group:g, type:"single",
      ask:"Did the accounts deduct any of this work as a repair?",
      help:"If they did, and it is a replacement, the earlier tax return has to be adjusted as well as the claim made. Your accountant will know.",
      opts:[["yes","Yes"],["no","No"],["unsure","Not sure"]],
      showIf:s33Feature,
      onSet:function(s,v){ if(v === "yes") s.s33b_deducted_as_repair = true; else if(v === "no") s.s33b_deducted_as_repair = false; else delete s.s33b_deducted_as_repair; }});

    /* AC-1 - switch CB_CTA.ct_rate_from_associated_companies (Rulebook I,
       I-Q3). Phase 132, 14 September 2026. Companies only. The count is a
       choice list because the flow has no whole-number input; "10 or more" is
       not a count, so it is kept as not known and flagged. */
    var acOn = function(s){ return CB_CTA.ct_rate_from_associated_companies === true && s.claimant_type === "company"; };
    Q.push({id:p+"51assoc", group:g, type:"single",
      ask:"How many associated companies did the company have in the accounting year the money was spent in — companies it controls, that control it, or that are under the same control as it?",
      help:"The corporation tax limits of £50,000 and £250,000 are shared between the company and its associated companies, so the count changes the rate your relief is worth. A company that did not trade or carry on a business in that year does not count. If you are not sure, say so — we will not assume there are none.",
      opts:[["0","None"],["1","1"],["2","2"],["3","3"],["4","4"],["5","5"],["6","6"],["7","7"],["8","8"],["9","9"],
            ["10plus","10 or more"],["unsure","Not sure"]],
      showIf:acOn,
      onSet:function(s,v){
        var n = (typeof v === "number") ? v : (/^[0-9]+$/.test(String(v)) ? parseInt(String(v), 10) : NaN);
        if(typeof n === "number" && isFinite(n) && n >= 0 && Math.floor(n) === n) s.associated_companies = n; else delete s.associated_companies;
        if(v === "10plus") flag(s,"ASSOCIATED COMPANIES - TEN OR MORE (AC-1) - the exact count is needed to set the marginal relief limits; until it is captured the full corporation tax range is used."); }});
    Q.push({id:p+"51profit", group:g, type:"currency", optional:true,
      ask:"What were the company’s taxable profits for that accounting year, before this claim?",
      help:"The figure on the corporation tax computation. It decides which rate the relief is worth: 19% on small profits, 25% on large, and an effective 26.5% in between. Leave it blank if you do not know — we will not guess.",
      showIf:acOn,
      onSet:function(s,v){ if(typeof v === "number" && isFinite(v) && v >= 0) s.taxable_profits = v; else delete s.taxable_profits; }});

    /* TP-1 - switch CB_CTA.income_tax_taper_band (Rulebook I, I-Q2). Phase
       132, 14 September 2026. Not for a company. A partnership is in the band
       only where one answer covers every partner. */
    Q.push({id:p+"51ani", group:g, type:"single",
      ask:"In the year the money was spent in, was the taxpayer’s adjusted net income between £100,000 and £125,140 — or, for a partnership, every partner’s?",
      help:"Above £100,000 the personal allowance is withdrawn at £1 for every £2 of income, so each pound in that band is taxed at an effective 60% (67.5% for a Scottish taxpayer). Allowances that bring income back down through the band save tax at that rate. Adjusted net income is total taxable income less items such as gross pension contributions and Gift Aid. If partners are in different positions, say so.",
      opts:[["yes","Yes — between £100,000 and £125,140"],["below","No — below £100,000"],["above","No — above £125,140"],
            ["differ","Partners are in different positions"],["unsure","Not sure"]],
      showIf:function(s){ return CB_CTA.income_tax_taper_band === true && !!s.claimant_type && s.claimant_type !== "company"; },
      onSet:function(s,v){ if(v === "yes") s.taper_band = true; else if(v === "below" || v === "above") s.taper_band = false; else delete s.taper_band; }});

    /* EL-C2 - switch CB_CTA.election_value_cut_to_lawful_max (Word question
       98). PHASE 153b, 4 October 2026. The seller's own cost of the fixtures
       the election covers: one of the two limits in s.198(3). The other, the
       price paid, the flow already asks. Moved straight after the election
       amount by place(). Blank is not known, never nil (N4). */
    Q.push({id:p+"51elcost", group:g, type:"currency", optional:true,
      ask:"What did the seller originally pay for the fixtures the election covers?",
      help:"An election cannot fix a value higher than what the seller paid for those fixtures, or higher than the price you paid. The seller\u2019s capital allowances records or their replies to your solicitor\u2019s questions usually show it. Leave it blank if you do not know.",
      showIf:function(s){ return CB_CTA.election_value_cut_to_lawful_max === true && s.election_document === "held" && !!s.election_quantified; },
      onSet:function(s,v){ if(typeof v === "number" && isFinite(v) && v > 0) s.election_seller_cost = v; else delete s.election_seller_cost; }});

    /* Word question 226 - PHASE 153b, 4 October 2026. Not a CB_CTA switch:
       it is DORMANT UNTIL WE ARE VAT-REGISTERED (CB_FEE.NO_CLAIM_VAT), and
       until then it is never shown and nothing reads it. Whether the client
       can reclaim VAT on the WORKS tells us about VAT on OUR FEE only where the
       business that paid for the works is the one we would invoice, and its
       VAT position has not changed since; this asks exactly that. Moved
       straight after the works-VAT question by place(). */
    Q.push({id:p+"51vatfee", group:g, type:"single",
      ask:"Is the business that paid for the works the one making this claim, with the same VAT position today?",
      help:"If it is, your answer about VAT on the works also tells us whether you can get back VAT on our fee. If anything has changed, we will not assume either way.",
      opts:[["yes","Yes \u2014 same business, nothing has changed"],["no","No \u2014 a different business, or the VAT position has changed"],["unsure","Not sure"]],
      showIf:function(s){ return typeof CB_FEE !== "undefined" && CB_FEE.NO_CLAIM_VAT.we_are_vat_registered === true &&
                                 (s.works_vat === "reclaim" || s.works_vat === "exempt"); },
      onSet:function(s,v){ if(v === "yes") s.works_vat_same_business = true; else if(v === "no") s.works_vat_same_business = false; else delete s.works_vat_same_business; }});

    return Q;
  }

  /* PHASE 132i, 16 September 2026 - A QUESTION MAY NOT READ AN ANSWER GIVEN
     AFTER IT. Two of the questions above are asked in the History block but
     read a fact set later in the flow: x51gtr shows only once the grant share
     (x17p) is known, and x12b - asked earlier - reads whether the seller was
     barred (x51barred). Walked forward once, neither showed; walked forward a
     second time on the same session (Back, then Continue), both did. Each flow
     calls place(Q, prefix) once, after its list is built and before its
     answers are wrapped: x51barred moves to just before x12b, and x51gtr to
     just after the grant amount (x17r), taking that question's group. Nothing
     moves while its question is absent, and a flow without x12b or x17r is
     left as it was. */
  function place(Q, p, flag){
    flag = flag || function(st, f){ if(st && Array.isArray(st.flags) && st.flags.indexOf(f) === -1) st.flags.push(f); };
    var at = function(id){ for(var i = 0; i < Q.length; i++) if(Q[i] && Q[i].id === id) return i; return -1; };
    var move = function(id, anchor, after){
      if(at(id) === -1 || at(anchor) === -1) return;
      var q = Q.splice(at(id), 1)[0], j = at(anchor);
      if(after) q.group = Q[j].group;
      Q.splice(after ? j + 1 : j, 0, q);
    };
    move(p + "51gtr", p + "17r", true);
    /* PHASE 153b - the seller's cost of the fixtures (EL-C2) reads whether the
       election is held and states an amount, so it goes straight after the
       question that asks the amount (x14v), taking its group. */
    move(p + "51elcost", p + "14v", true);

    /* PHASE 153b, 4 October 2026 - E-8 READS THE SELLER QUESTION (Word
       question 73). With CB_CTA.s187a_needs_entitled_owner on, "A private
       landlord who let it out as homes" raises the evidence flag the retired
       x51barred question raised on "yes". Off, the seller question does
       exactly what it did. The wrapper calls the question's own onSet first,
       so the fact it records is the question's, never ours. */
    var seller = at(p + "12");
    if(seller !== -1 && typeof Q[seller].onSet === "function"){
      var sellerSet = Q[seller].onSet;
      Q[seller].onSet = function(st, v){
        var out = sellerSet(st, v);
        if(CB_CTA.s187a_needs_entitled_owner === true && v === "residential_landlord" && st) flag(st, E8_SELLER_FLAG);
        return out;
      };
    }

    /* PHASE 153b, 4 October 2026 - THE WORKS-VAT ANSWER IS KEPT (Word question
       226). Each flow asks "Was VAT charged on the spend(ing), and can the
       business/practice reclaim it?" and, outside supported living, kept the
       answer nowhere on the session. It is now kept as works_vat, alongside
       whatever the question already did, so CB_FEE.clientVatFromWorks can read
       it. It moves no figure: what it may tell us about VAT on OUR fee is read
       only with the confirmation below, and only once we are VAT-registered. */
    for(var k = 0; k < Q.length; k++){
      if(Q[k] && /^Was VAT charged on the spend/.test(Q[k].ask || "") && typeof Q[k].onSet === "function"){
        (function(q){
          var own = q.onSet;
          q.onSet = function(st, v){ var out = own(st, v); if(st){ if(typeof v === "string" && v) st.works_vat = v; else delete st.works_vat; } return out; };
        })(Q[k]);
        move(p + "51vatfee", Q[k].id, true);
        break;
      }
    }
    return Q;
  }

  /* The flag the seller question raises for E-8 with its switch on - the words
     the retired x51barred question used. */
  var E8_SELLER_FLAG = "SELLER ARGUABLY NEVER ENTITLED (E-8) \u2014 evidence what the seller was and how the building was used in their hands. This removes a ceiling, so it needs to be right.";

  return { questions:questions, place:place };
})();



/* ---------------------------------------------------------------------------
   CB_POOL — main-rate vs special-rate split.   Board item D-2 (12843119376).

   DEFECT FIXED: the engine emitted one blended QE figure. Three things need
   the split and none of them can be done without it:
     - writing-down rates differ between the two pools;
     - Full Expensing is new MAIN-rate only, the 50% FYA new SPECIAL-rate only,
       so the Stage 7 speed narrative cannot be sized;
     - CA26850 requires a s.198 election to distinguish special-rate from
       main-rate fixtures, so an undifferentiated figure is an election
       VALIDITY risk, not just a presentation gap (Rulebook C row E-B10; C-8).

   NO DEFAULT RATIO IS ASSERTED. Guessing a special-rate share would move real
   money between a 14% pool and a 6% pool on no evidence, and would put a
   figure in front of a client that no surveyor has stood behind. Where no M&E
   breakdown has been supplied the answer is "not yet determined" plus a named
   document request. Deriving a defensible indicative range per sector is
   calibration work and belongs with the cost library.
   --------------------------------------------------------------------------- */
var CB_POOL = (function(){

  var BASIS = {
    MEASURED:   "measured",    /* priced M&E schedule / BoQ / surveyor elements */
    INDICATIVE: "indicative",  /* calibrated cost library — NOT YET AVAILABLE */
    UNKNOWN:    "unknown"      /* default */
  };

  function basisOf(s){
    if(s && s.pool_split_basis) return s.pool_split_basis;
    if(s && typeof s.sr_share_lo === "number" && typeof s.sr_share_hi === "number")
      return BASIS.MEASURED;
    return BASIS.UNKNOWN;
  }

  /* Returns the pool split for a QE range. main_lo is paired with special_hi
     (and vice versa) so neither pool figure can be read optimistically.

     Where the split is undetermined this returns flagCode
     POOL_SPLIT_NOT_DETERMINED on the result. It deliberately does NOT push
     into s.flags: s.flags drives the referral/estimate outcome, and an
     undetermined pool split is the normal state before a survey. It blocks the
     TAX-TIMING layer, which is what D-2 says it blocks — it does not
     invalidate the entitlement estimate. */
  function split(s, QE_lo, QE_hi, A){
    var basis = basisOf(s);

    if(basis === BASIS.UNKNOWN){
      if(A){
        A.push("the figure above is not yet split between main-rate plant (written down faster) and special-rate integral features (written down slower) \u2014 that split needs the mechanical and electrical breakdown");
        A.push("because of that, no first-year figure is shown: Full Expensing applies to new main-rate plant only and the 50% first-year allowance to new special-rate only");
      }
      return { basis:basis, determined:false,
               main:[null,null], special:[null,null],
               flagCode:"POOL_SPLIT_NOT_DETERMINED" };
    }

    var srLo = s.sr_share_lo, srHi = s.sr_share_hi;
    var spLo = QE_lo * srLo, spHi = QE_hi * srHi;
    var mnLo = QE_lo - (QE_hi * srHi), mnHi = QE_hi - (QE_lo * srLo);
    /* S33-1 (Phase 132): spend s.33B turns into a replacement is special-rate by
       statute, so it goes into that pool whole rather than being split by the
       shares measured for the rest. Zero, and this block does nothing, while
       CB_CTA.s33b_aggregation is off. */
    var s33 = CB_S33B.specialAddition(s);
    if(s33 > 0){
      s33 = Math.min(s33, QE_lo, QE_hi);
      var qLo = QE_lo - s33, qHi = QE_hi - s33;
      spLo = qLo * srLo + s33; spHi = qHi * srHi + s33;
      mnLo = qLo - (qHi * srHi); mnHi = qHi - (qLo * srLo);
    }
    if(mnLo < 0) mnLo = 0;
    if(mnHi < 0) mnHi = 0;
    if(A) A.push("split between the two pools taken from the "
      + (basis === BASIS.MEASURED ? "priced element breakdown supplied" : "sector cost library")
      + " \u2014 special-rate integral features are written down more slowly than main-pool plant");
    return { basis:basis, determined:true,
             main:[mnLo,mnHi], special:[spLo,spHi], flagCode:null };
  }

  /* D-4: a taxonomy row tagged FOLLOWS_PLANT (s.25 works) has no pool of its
     own - it takes the pool of the element it serves, and stays unresolved if
     that element's pool is itself an open call. */
  function poolOfRow(row, parent){
    if(row && row.pool === "FOLLOWS_PLANT") return CB_S25.poolOf(parent);
    return row ? row.pool : null;
  }

  /* CA26850: an election that does not distinguish the two pools is unsafe. */
  function electionSplitSafe(pool){ return !!(pool && pool.determined); }

  return { BASIS:BASIS, basisOf:basisOf, split:split,
           poolOfRow:poolOfRow, electionSplitSafe:electionSplitSafe };
})();


/* ---------------------------------------------------------------------------
   CB_S25 — building alterations incidental to installing plant.
   Board item D-4 (12843118605).

   DEFECT FIXED: s.25 was a trailing clause in each sector's main-pool
   paragraph rather than a claimable category. Two things followed from that,
   and both cost the client money:

     1. The works were implicitly main-pool. They are not: s.25 treats them as
        expenditure ON THE PLANT, so they take the pool of the plant they
        serve. Chasing for a special-rate electrical run is special-rate.

     2. On a purchase the buyer's own s.25 spend was treated as sitting under
        the cap. s.185(3) gives the past owner's disposal value PLUS the
        buyer's s.25 expenditure, so an election value is NOT an absolute
        ceiling on the buyer (Rulebook C section 5; board item C-4, which
        carries the cap arithmetic itself).

   The limit is Urenco Chemplants [2022] EWCA Civ 1587 (CA) at [97]:
   fabric that merely HOSTS plant is not
   expenditure on the plant. Every s.25 line must name its parent element.
   --------------------------------------------------------------------------- */
var CB_S25 = (function(){

  /* The works inherit the parent's pool. An unresolved parent pool stays
     unresolved on the works - it is not defaulted to main. */
  function poolOf(parent){
    if(!parent || !parent.pool) return null;
    if(parent.pool === "APPORTION") return "APPORTION";
    return parent.pool;
  }

  /* An s.25 line with no named parent is unevidenced and is not claimed. */
  function claimable(line){
    return !!(line && line.parent_element_id && line.amount > 0);
  }

  /* s.185(3): maximum allowable amount = past owner's disposal value + the
     buyer's own s.25 expenditure. Returns the "+ I" limb only; C-4 owns the
     full cap chain. */
  function additionToCap(s){
    var v = s && s.s25_alterations_expenditure;
    return (typeof v === "number" && v > 0) ? v : 0;
  }

  /* C-4 (item 12840979279), switch CB_CTA.s185_plus_own_s25, waits on C-Q6.

     THE DEFECT. s.185(3) sets the maximum allowable amount at the past
     owner's disposal value PLUS the buyer's own s.25 expenditure. The engine
     applies the elected/stated figure as a flat ceiling, so the buyer's own
     building-alteration spend is swallowed by a cap that on this reading is
     not supposed to reach it. Money: UNDERSTATES claims.

     OFF (today): returns 0. The cap is whatever the document says, and the
     buyer's own s.25 spend sits inside it.
     ON: returns the buyer's own s.25 spend, to be added to the ceiling — but
     only where a ceiling actually bit. Adding it where nothing capped would
     inflate a band that was never limited in the first place.

     Note for whoever reviews this: until 12 September 2026 CB_S25.caveats
     told every client, with the switch off, that their own alterations "sit
     on top of any election cap rather than inside it" - the C-4 reading under
     arithmetic that did the opposite. Phase 129 tied that sentence to this
     switch rather than editing it one way, so the wording no longer decides
     C-Q6: off, the client is told the lower reading is used and unconfirmed;
     on, the original sentence, which the switched arithmetic makes true. */
  function capUplift(s, el){
    if(!CB_CTA.s185_plus_own_s25) return 0;
    if(!el) return 0;
    var capped = (el.outcome === "CAP-ELECT" || el.outcome === "NOMINAL" ||
                  el.outcome === "CAP-DV");
    if(!capped) return 0;
    return additionToCap(s);
  }

  /* D-5 (item 12843022045), switch CB_CTA.urenco_provision_of, waits on D-Q4.

     THE DEFECT. Urenco widened "expenditure on the provision of" plant. On
     that reading, installing and commissioning a List C item is expenditure
     on the provision of the item itself and qualifies in its own right. The
     engine admits it only through s.25, and only where the client can tie it
     to a named parent element — which a commissioning invoice rarely does.
     Money: UNDERSTATES claims.

     OFF (today): returns 0. Commissioning spend with no named parent element
     is dropped.
     ON: returns the provision-of spend, DE-DUPLICATED against any s.25 line
     for the same spend. The same pound must not be claimed twice, and where
     the client has already entered it as an s.25 alteration it is the same
     pound. */
  function provisionUplift(s){
    if(!CB_CTA.urenco_provision_of) return 0;
    var p = s && s.provision_of_expenditure;
    if(typeof p !== "number" || !(p > 0)) return 0;
    return Math.max(0, p - additionToCap(s));
  }

  function caveats(s, A){
    if(!A) return;
    A.push("building alterations needed to install the plant \u2014 chasing, forming openings, builder\u2019s work in connection \u2014 are claimable as part of the plant itself, and are frequently left out of a claim");
    /* THE WORDING FOLLOWS ITS SWITCH. Phase 129, 12 September 2026 (item
       12840979279). Until then this sentence stated the C-4 reading - "on top
       of any election cap" - to every client, while with the switch off the
       arithmetic kept their alterations INSIDE the cap. Neither half now
       decides C-Q6: the switch still decides the number, and the client is
       told what the number actually did. Off says the lower reading is used
       and that it is unconfirmed; on says what the switched arithmetic does. */
    if(additionToCap(s) > 0){
      if(CB_CTA.s185_plus_own_s25)
        A.push("your own installation alterations sit on top of any election cap rather than inside it, because the statutory ceiling is the seller\u2019s disposal value plus your own alteration spend");
      else
        A.push("your own installation alterations have been kept inside any election cap in this estimate rather than added on top of it \u2014 whether the ceiling is the seller\u2019s disposal value plus your own alteration spend is not yet confirmed by a chartered tax adviser, so the lower reading is the one used");
    }
  }

  return { poolOf:poolOf, claimable:claimable,
           additionToCap:additionToCap, caveats:caveats,
           capUplift:capUplift, provisionUplift:provisionUplift };
})();


/* ---------------------------------------------------------------------------
   CB_S33B - CAA 2001 s.33B: when work on an integral feature is a replacement.
   Phase 132, 14 September 2026. Rulebook G section 3 (G-5) and finding G-14.
   Switch CB_CTA.s33b_aggregation (S33-1), waiting on G-Q3 and G-Q4.

   THE RULE, verified on legislation.gov.uk 14 September 2026
     s.33A(5) lists the integral features. s.33B(2): spend on one of them that
     is more than 50% of the cost of replacing it "at the time the expenditure
     is incurred" is treated as its replacement - capital, special rate, and
     not deductible (s.33A(3)). s.33B(3) and (4): where that initial spend is
     not more than 50%, further spend on the SAME feature in the 12 months
     beginning with the initial spend is added to it, and if the total is more
     than 50% of the replacement cost "at the time the initial expenditure was
     incurred", both are treated as a replacement. s.33B(5): the assessments
     and adjustments needed to give effect to that - the repair already
     deducted comes back out.

   HOW IT IS WORKED OUT
     Per feature, tranches in date order. Each tranche not already caught is a
     candidate first spend: caught on its own under s.33B(2) if it is more than
     half the replacement cost at its own date; otherwise every uncaught tranche
     dated inside the 12 months beginning with it is totalled, and if that is
     more than half the replacement cost at the FIRST date, all of them are
     caught under s.33B(4). The first window that passes catches every tranche
     inside it.

   N4 - NOTHING UNKNOWN RELIEVES THE CLIENT
     No replacement cost for a date: nothing measured from that date passes.
     No usable date or amount: the tranche is left out, and says so.
     Sameness is the grouping: tranches the caller lists under one feature are
     that feature. fromState puts later work under the first only where the
     client said it was the same system; "not sure" and no answer both leave it
     on its own. An unknown "deducted as a repair" still raises the s.33B(5)
     flag, because only a known "no" rules the adjustment out.
   --------------------------------------------------------------------------- */
var CB_S33B = (function(){

  var FEATURES = {
    electrical:          "an electrical system, including a lighting system",
    cold_water:          "a cold water system",
    heating_ventilation: "a space or water heating system, or a powered system of ventilation, air cooling or air purification",
    lift:                "a lift, an escalator or a moving walkway",
    solar_shading:       "external solar shading"
  };

  function isoDate(v){
    if(typeof v !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v)) return null;
    var d = new Date(v + "T00:00:00Z");
    return (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) ? null : v;
  }
  function amountOf(v){ return (typeof v === "number" && isFinite(v) && v > 0) ? v : null; }

  /* THE 12 MONTHS BEGINNING WITH THE FIRST SPEND. That day is the first day,
     so the period ends the day before the same date a year on, and a tranche
     is inside it if it is dated before that date. A 29 February start has no
     such date in the next year; the period then runs to the end of February,
     so the first date outside it is 1 March. */
  function firstDayOutside(iso){
    var y = parseInt(iso.slice(0, 4), 10) + 1, m = parseInt(iso.slice(5, 7), 10) - 1, d = parseInt(iso.slice(8, 10), 10);
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    var out = (d > last) ? new Date(Date.UTC(y, m + 1, 1)) : new Date(Date.UTC(y, m, d));
    return out.toISOString().slice(0, 10);
  }

  function assessFeature(f){
    var out = { feature:(f && f.feature) || null, caught:[], caughtAmount:0, leftOut:[], repairAdjustment:false };
    if(!f || !Array.isArray(f.tranches)) return out;
    var rc = (f.replacement_cost_by_date && typeof f.replacement_cost_by_date === "object") ? f.replacement_cost_by_date : {};
    var T = [];
    f.tranches.forEach(function(t, i){
      var d = isoDate(t && t.date), a = amountOf(t && t.amount);
      if(d === null){ out.leftOut.push({ index:i, why:"its date is not known" }); return; }
      if(a === null){ out.leftOut.push({ index:i, why:"its cost is not known" }); return; }
      T.push({ index:i, date:d, amount:a, deducted_as_repair:(t.deducted_as_repair === false ? false : (t.deducted_as_repair === true ? true : null)) });
    });
    T.sort(function(x, y){ return x.date < y.date ? -1 : (x.date > y.date ? 1 : x.index - y.index); });
    var rule = [];
    for(var i = 0; i < T.length; i++){
      if(rule[i]) continue;
      var R = amountOf(rc[T[i].date]);
      if(R === null) continue;   /* N4: not measurable from this date */
      if(T[i].amount > R / 2){ rule[i] = "s.33B(2)"; continue; }
      var end = firstDayOutside(T[i].date), total = 0, inside = [];
      for(var j = i; j < T.length && T[j].date < end; j++){
        if(!rule[j]){ total += T[j].amount; inside.push(j); }
      }
      if(total > R / 2) inside.forEach(function(k){ rule[k] = "s.33B(4)"; });
    }
    T.forEach(function(t, k){
      if(!rule[k]) return;
      out.caught.push({ index:t.index, date:t.date, amount:t.amount, rule:rule[k] });
      out.caughtAmount += t.amount;
      if(t.deducted_as_repair !== false) out.repairAdjustment = true;
    });
    return out;
  }

  /* features: [{ feature, tranches:[{date, amount, deducted_as_repair}],
     replacement_cost_by_date:{ "YYYY-MM-DD": cost } }]. A pure function of
     what it is given - the switch is read by uplift, not here. */
  function assess(features){
    var list = Array.isArray(features) ? features : [];
    var out = { caught:0, features:[], repairAdjustment:false };
    list.forEach(function(f){
      var r = assessFeature(f);
      out.features.push(r);
      out.caught += r.caughtAmount;
      if(r.repairAdjustment) out.repairAdjustment = true;
    });
    return out;
  }

  /* The flow's answers as features. Later work joins the first ONLY on a
     known "same system"; otherwise it is its own feature with no replacement
     cost, so it can never pass - which is what "not known" has to mean. */
  function fromState(s){
    if(!s || !FEATURES.hasOwnProperty(s.s33b_feature)) return [];
    var repair = (s.s33b_deducted_as_repair === true || s.s33b_deducted_as_repair === false) ? s.s33b_deducted_as_repair : null;
    var rc = {};
    if(isoDate(s.s33b_first_date) !== null && amountOf(s.s33b_replacement_cost) !== null) rc[s.s33b_first_date] = s.s33b_replacement_cost;
    var first = { date:s.s33b_first_date, amount:s.s33b_first_amount, deducted_as_repair:repair };
    if(s.s33b_more_work !== "yes") return [{ feature:s.s33b_feature, tranches:[first], replacement_cost_by_date:rc }];
    var second = { date:s.s33b_second_date, amount:s.s33b_second_amount, deducted_as_repair:repair };
    if(s.s33b_same_feature === true) return [{ feature:s.s33b_feature, tranches:[first, second], replacement_cost_by_date:rc }];
    return [{ feature:s.s33b_feature, tranches:[first], replacement_cost_by_date:rc },
            { feature:s.s33b_feature, tranches:[second], replacement_cost_by_date:{} }];
  }

  function money(n){ return "£" + Math.round(n).toLocaleString("en-GB"); }

  /* The sector flows' one call. OFF: returns 0 and touches nothing. ON: the
     caught total, which the flow adds to qualifying expenditure, recorded on
     the state for CB_POOL.split to put in the special-rate pool. */
  function uplift(s, A, flag){
    if(CB_CTA.s33b_aggregation !== true) return 0;
    var feats = fromState(s);
    var r = assess(feats);
    if(!(r.caught > 0)){
      if(s) delete s.s33b_special_addition;
      if(feats.length && A) A.push("the work on " + FEATURES[s.s33b_feature] + " has not been treated as replacing it: it is not established that it came to more than half the cost of replacing the whole system, on its own or with further work on the same system within twelve months of the first (CAA 2001 s.33B)");
      return 0;
    }
    s.s33b_special_addition = r.caught;
    var rules = [];
    r.features.forEach(function(f){ f.caught.forEach(function(c){ if(rules.indexOf(c.rule) === -1) rules.push(c.rule); }); });
    if(A) A.push(money(r.caught) + " of work on " + FEATURES[s.s33b_feature] + " has been treated as replacing it, because it came to more than half the cost of replacing the whole system (CAA 2001 " + rules.join(" and ") + "), so it is capital expenditure in the special-rate pool rather than a repair");
    if(flag) flag("s.33B REPLACEMENT APPLIED (S33-1) — " + money(r.caught) + " of integral-feature work added to special-rate qualifying expenditure. This is a SWITCHED position (CB_CTA.s33b_aggregation) and stands only if G-Q3 and G-Q4 have been answered that way; evidence each invoice date, the cost, and the replacement cost of the whole system at the first date.");
    if(r.repairAdjustment && flag) flag("s.33B(5) ADJUSTMENT — work now treated as a replacement was deducted as a repair, or it is not known that it was not. The return that took the deduction needs adjusting as well as the claim being made; tell the client's accountant.");
    return r.caught;
  }

  /* CB_POOL.split's reading: nothing unless the switch is on and uplift set it. */
  function specialAddition(s){
    if(CB_CTA.s33b_aggregation !== true || !s) return 0;
    return amountOf(s.s33b_special_addition) || 0;
  }

  return { FEATURES:FEATURES, assess:assess, fromState:fromState, uplift:uplift,
           specialAddition:specialAddition, firstDayOutside:firstDayOutside };
})();


/* ---------------------------------------------------------------------------
   CB_ELECTION — s.198 / s.199 elections.   Rulebook C, decision order X0-X8.
   Board item C-1 (12840953128) and the rest of the Module C series.

   DEFECT FIXED (C-1, BLOCKER): the engine took "yes, there was an election"
   as a satisfied fixed-value requirement and capped at whatever figure the
   client typed. It asked for no document and ran no validity test.

   s.187B(1) puts the burden on the client. "The seller says there was one" is
   not evidence, and an election that fails the s.201 content requirements is
   not an election at all - which leaves the fixtures claim at NIL rather than
   at the figure the document states. That is the defect that produces a
   billed claim which later fails.
   --------------------------------------------------------------------------- */
var CB_ELECTION = (function(){

  var OUT = {
    CAP_ELECT: "CAP-ELECT",  /* valid election - capped at the elected value */
    NIL:       "NIL",        /* invalid and out of time, or no route */
    INDET:     "INDET",      /* evidence required; conservative floor nil */
    LIVE:      "LIVE",       /* defective but the window is open - remake it */
    NOMINAL:   "NOMINAL",    /* valid election at a de minimis value (C-5) */
    NONE:      "NONE"        /* no election was made (Rulebook C Group 5) */
  };

  /* The six things a valid election must contain. Tested individually so the
     failure can be NAMED - "your election is invalid" is not actionable,
     "it has no stated amount, which s.201(2) requires" is. */
  var CONTENT = [
    { key:"amount",   prov:"s.201(2)",    label:"a quantified amount \u2014 not a formula, \u201cmarket value\u201d or \u201cto be agreed\u201d" },
    { key:"plant",    prov:"s.201(3)(c)", label:"the plant and machinery identified sufficiently" },
    { key:"land",     prov:"s.201(3)(d)", label:"the relevant land identified sufficiently" },
    { key:"interest", prov:"s.201(3)(e)", label:"the interest acquired or lease granted particularised" },
    { key:"utrs",     prov:"s.201(3)(f)", label:"both parties\u2019 tax references, or a statement that a party has none" },
    { key:"both",     prov:"s.198(2)",    label:"made jointly \u2014 one party\u2019s document is not an election" }
  ];

  /* -------------------------------------------------------------------------
     X3 - was it made in time?   Board item C-2 (12840960909).

     s.201(1): an election has no effect unless notice of it is given to HMRC
     within TWO YEARS of the acquisition or the grant of the lease. Two points
     the engine previously had no way to hold:

       1. The limit runs to NOTIFICATION, not to signature. A document dated
          inside the window that was notified outside it is out of time. That
          is why election_notified_date is a separate field from any date on
          the face of the document.

       2. s.201(1) IS NOT THE SAME PROVISION AS THE s.187A FIXED-VALUE
          REQUIREMENT WINDOW. Both run two years from the same event, which is
          why they get conflated, but they do different work: s.187A(7) governs
          whether the FVR can still be satisfied at all, s.201(1) governs
          whether THIS election has effect. One can fail while the other holds.
          Module B owns the FVR window; this owns s.201(1).

     s.201(1A) disapplies the limit where an application was made to the
     tribunal under s.187A(7)(a) within the period and is still undetermined
     (Rulebook C row E-B3).
     ------------------------------------------------------------------------- */
  var TWO_YEARS_MS = 2 * 365.25 * 24 * 60 * 60 * 1000;   /* PHASE 159d: no longer read here - twoYearsFrom */
  /* PHASE 159d (C10, E14): "THE PERIOD OF 2 YEARS BEGINNING WITH" A DATE, IN CALENDAR TERMS. It ends on the day before
     the second anniversary (a 1 June 2025 purchase: 31 May 2027), whatever leap days fall inside it. It was 730.5 days
     after the date, which put the end at noon on the anniversary, or a day later across a 29 February. OUR READING, put to
     the tax adviser; it can only close a period, by a day. */
  function twoYearsFrom(d){
    if(!(d instanceof Date) || isNaN(d.getTime())) return null;
    return new Date(Date.UTC(d.getUTCFullYear() + 2, d.getUTCMonth(), d.getUTCDate()) - 24 * 60 * 60 * 1000);
  }
  /* PHASE 159d: a moment as its UK date, "YYYY-MM-DD", so the last day of a period is open all day. */
  function ukDayOf(d){
    try { return new Intl.DateTimeFormat("en-CA", { timeZone:"Europe/London", year:"numeric", month:"2-digit", day:"2-digit" }).format(d); }
    catch(e){ return d.toISOString().slice(0, 10); }
  }

  /* PHASE 159b (E13): an ISO date ("2014-04-01", or with a time) or a Date, and nothing else. "01/04/2014" was read
     the American way (4 January), and a bare year "2014" as 1 January 2014 — a relieving reading of a date that
     could be any day that year. Anything else is NOT KNOWN, and an unknown date relieves nothing (N4). */
  function parseDate(v){
    if(!v) return null;
    if(!(v instanceof Date) && !(typeof v === "string" && /^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:\d{2})?)?$/.test(v.trim()))) return null;
    var d = (v instanceof Date) ? v : new Date(v.trim().length === 10 ? v.trim() + "T00:00:00Z" : v.trim());
    return isNaN(d.getTime()) ? null : d;
  }

  /* The deadline: two years from acquisition or grant. */
  function electionDeadline(s){
    var acq = parseDate(s && (s.acquisition_date || s.grant_date));
    return acq ? twoYearsFrom(acq) : null;
  }

  /* Was the EXISTING election notified in time? true / false / null(unknown). */
  function notifiedInTime(s){
    s = s || {};
    var deadline = electionDeadline(s);
    if(!deadline) return null;                       /* no acquisition date - R-B3 */

    /* s.201(1A) - a tribunal application lodged inside the period and still
       undetermined disapplies the limit entirely. */
    var trib = parseDate(s.tribunal_application_date);
    if(trib && trib <= deadline && s.tribunal_status === "undetermined") return true;

    var notif = parseDate(s.election_notified_date);
    if(!notif) return null;
    return notif <= deadline;
  }

  /* Can a FRESH election still be made today? Governs LIVE versus NIL. */
  function windowOpen(s){
    s = s || {};
    if(s.__windowOpen) return s.__windowOpen(s);     /* test hook */
    var deadline = electionDeadline(s);
    if(!deadline) return null;
    var trib = parseDate(s.tribunal_application_date);
    if(trib && trib <= deadline && s.tribunal_status === "undetermined") return true;
    /* PHASE 153f, 4 October 2026 (noted 2 Oct): the clock the engine is GIVEN (s.__now, as the back end's legal check
       passes it), and the real clock only when none is given. It read the real clock before, so a case run for a
       fixed date could get the wrong answer either side of the deadline. */
    var today = s.__now ? parseDate(s.__now) : null;
    return (today || new Date()) <= deadline;
  }

  /* -------------------------------------------------------------------------
     X1 - which section could apply?   Board item C-3 (12840953263).

     THE MARKET SHORTHAND IS WRONG. "s.198 for a freehold, s.199 for a lease"
     is what the trade says and it is not what the statute does. The section is
     determined by which item of the s.196 disposal-value Table the transaction
     falls into. s.198(1) reaches items 1 and 9 ("or 9" inserted by FA 2012
     Sch 10 para 3(a)); s.199 reaches item 5:

       item 1  sale of the qualifying interest at not less than market value
               -> s.198
       item 9  permanent discontinuance of the qualifying activity followed
               by the sale of the qualifying interest
               -> s.198
       item 5  incoming lessee pays a premium AND lessor and lessee make a
               joint s.183 election
               -> s.199

     CORRECTED 13 SEPTEMBER 2026 (Phase 129a). Until then this comment gave
     item 9 as "incoming lessee pays a premium at or above market value, and
     NO s.183 election was made -> s.198, a LEASE, under s.198". The Table,
     read on legislation.gov.uk on 12 and 13 September 2026, does not say
     that. The lease case comes from CA26800, which says a s.198 election is
     available where an incoming lessee has paid a premium at or above market
     value AND NAMES NO TABLE ITEM. Whether anything carries that case into
     s.198 is a question for the tax adviser (CAPREBATE QUESTIONS, section
     two). The code below keeps today's reading - a lease premium with no
     s.183 election answered as s.198, item 9 - while
     CB_CTA.lease_premium_not_item9 is off, and answers "not established"
     when it is on.

     So on a lease the discriminator is not that it is a lease. It is whether a
     s.183 election was made. Get it wrong and the election is made under the
     wrong section, which is a validity defect (Rulebook C row E-B9).

     Sales below market value fall into items 2/3, where NO election is
     available at all and the district valuer route applies instead (E-A4).
     ------------------------------------------------------------------------- */
  function section(s){
    s = s || {};
    if(s.__section) return s.__section(s);            /* test hook */

    switch(s.transaction_type){

      case "sale":            /* s.196 Table item 1 */
        return { section:"s.198", item:1, available:true,
                 why:"sale of the qualifying interest at not less than market value \u2014 s.196 Table item 1" };

      case "lease_premium":   /* item 5 where a joint s.183 election was made;
                                 with none, item 9 today, and "not
                                 established" behind
                                 CB_CTA.lease_premium_not_item9 */
        if(s.s183_election_made === "yes")
          return { section:"s.199", item:5, available:true,
                   why:"a premium was paid for a new lease and a joint s.183 election was made \u2014 s.196 Table item 5" };
        if(s.s183_election_made === "no" && CB_CTA.lease_premium_not_item9)
          return { section:null, item:null, available:null, switched:"lease_premium_not_item9",
                   why:"a premium was paid for a new lease with no joint s.183 election. Which item of the s.196 Table that falls under, and whether a s.198 election is available on it at all, is not established \u2014 item 9 is a permanent discontinuance followed by a sale, and s.198 reaches only items 1 and 9. This is a switched position (CB_CTA.lease_premium_not_item9) that stands only if a chartered tax adviser has answered it that way",
                   action:"put to the tax adviser: on a lease granted for a premium with no joint s.183 election, which item of the s.196 Table applies, if any, and whether a s.198 election is available" };
        if(s.s183_election_made === "no")
          return { section:"s.198", item:9, available:true,
                   why:"a premium was paid for a new lease with no s.183 election \u2014 s.196 Table item 9, which sits under s.198 and not s.199 despite being a lease" };
        return { section:null, item:null, available:null,
                 why:"a premium was paid for a new lease, but whether a joint s.183 election was made is unknown \u2014 that single fact decides whether this is s.198 or s.199" };

      case "below_market":    /* items 2 and 3 */
        return { section:null, item:null, available:false,
                 why:"the transaction was not at market value, so it falls outside s.196 Table items 1, 5 and 9. No election is available on it at all",
                 action:"the value is settled through the district valuer route instead. Any document describing itself as a s.198 election here has no statutory effect" };

      default:
        return { section:null, item:null, available:null,
                 why:"the transaction has not been characterised, so the available section cannot be determined" };
    }
  }

  /* -------------------------------------------------------------------------
     Nominal elections.   Board item C-5 (12840979280).

     A GBP 1 election is VALID. Neither s.198(3) nor s.199(3) contains a floor -
     both set only a ceiling. HMRC's own worked example at CA26850 has an exempt
     charity and its seller agreeing a nominal figure on solar panels precisely
     so the position can be handed on, and treats that as an ordinary and proper
     use of the provision. A floor at tax written-down value was consulted on in
     2011 and NOT enacted.

     So a nominal election:
       - is valid, and satisfies the fixed value requirement;
       - is IRREVOCABLE (s.200(3)) - there is no variation mechanism and
         TMA 1970 s.42 is expressly disapplied by s.201(5);
       - fixes the disposal value for s.185, which means it BINDS EVERY
         SUBSEQUENT OWNER, not just the party who signed it.

     For a business built on retrospective recovery this is the single most
     important fact to establish early, and the honest client-facing statement
     is that the previous owners have already used up the relief. Running the
     full flow to arrive at a figure of a few pounds wastes our time and insults
     the client. This produces a REASONED NEGATIVE instead - which Rulebook C
     is explicit is a deliverable, not a failure.

     THE THRESHOLD BELOW IS COMMERCIAL, NOT STATUTORY. There is no de minimis
     in the legislation. These numbers decide only whether we stop early; they
     decide nothing about entitlement, and they are meant to be tuned.
     ------------------------------------------------------------------------- */
  var NOMINAL_ABSOLUTE = 1000;      /* at or below this, nominal on any deal size */
  var NOMINAL_FRACTION = 0.005;     /* or below 0.5% of what was paid */

  function isNominal(s){
    var v = s && s.election_value;
    if(typeof v !== "number" || v < 0) return false;
    if(v <= NOMINAL_ABSOLUTE) return true;
    var paid = s.base_amount;
    return (typeof paid === "number" && paid > 0 && v < paid * NOMINAL_FRACTION);
  }

  /* The reasoned negative. Returned as a terminal so the flow can stop. */
  function nominalTerminal(s){
    var v = s.election_value;
    return {
      type:"neg",
      code:"REASONED NEGATIVE \u2014 ELECTION ALREADY USED THE RELIEF",
      title:"The fixtures relief on this property has already been used",
      msg:"The election fixes your qualifying expenditure on the fixtures it covers at "
          + (typeof gbp === "function" ? gbp(v) : ("\u00a3" + v))
          + ". That is a valid election \u2014 there is no minimum figure in the legislation, only a maximum \u2014 "
          + "and it cannot be revoked, varied or corrected by agreement. It also fixes the disposal value passed "
          + "down the chain, so it binds every future owner of this property, not just the parties who signed it. "
          + "The honest answer is that the earlier owners have already taken this relief, and there is no route to "
          + "recover it. We would rather tell you that now than bill you to reach the same conclusion.",
      pivot:"Two things are still worth checking, and neither is affected by the election: "
          + "<b>fixtures the election does not actually cover</b> \u2014 the rules work asset by asset, so items "
          + "outside its scope are assessed on their own facts; and <b>your own installation and alteration spend</b> "
          + "\u2014 building work you paid for to install plant sits on top of the elected figure rather than inside it."
    };
  }

  /* -------------------------------------------------------------------------
     X7 - what does the election actually COVER?   Board item C-6 (12840953129).

     The fixtures rules operate ASSET BY ASSET. CA26850 accepts a degree of
     amalgamation where it will not distort the computation, but is explicit
     that since integral features were introduced it is necessary to
     distinguish special-rate from main-rate fixtures - and that an election
     covering all the fixtures across a PORTFOLIO of properties has never been
     regarded as acceptable.

     THE CONSEQUENCE, and it runs in the client's favour:

       An election listing four items at GBP 1 does not extinguish a claim on
       the twenty items it does not mention.

     Fixtures outside an election's scope are governed by whichever entitlement
     branch applies to them ON THEIR OWN FACTS. Treating a scoped election as
     though it covered everything writes off claims that were never elected
     away. Rulebook C calls this one of the few places in the whole engine
     where careful reading creates value rather than removing it.
     ------------------------------------------------------------------------- */
  var SCOPE = {
    ALL:     "all_fixtures",   /* a general description covering the fixtures generally */
    LISTED:  "listed_items",   /* a schedule of specific items - the rest is NOT covered */
    UNCLEAR: "unclear"
  };

  function scopeOf(s){
    s = s || {};
    return {
      mode:  s.election_scope || SCOPE.UNCLEAR,
      items: s.election_scope_items || [],
      multiProperty: s.election_multi_property === "yes"
    };
  }

  /* A nominal election only kills the claim where it covers the fixtures
     generally. Scoped to a schedule, it kills only what it names - which is
     precisely the point above. C-5's reasoned negative is gated on this. */
  function nominalIsTerminal(s){
    return isNominal(s) && scopeOf(s).mode !== SCOPE.LISTED;
  }

  /* -------------------------------------------------------------------------
     The main-rate / special-rate split, taken FROM THE ELECTION.
     Board item C-8 (12840979543).

     CA26850: since integral features were introduced it is necessary to
     distinguish fixtures qualifying at the SPECIAL rate from those qualifying
     at the MAIN rate. An election stating a single undifferentiated figure
     across both is therefore a VALIDITY RISK on the document itself
     (Rulebook C row E-B10), not merely an inconvenience downstream.

     It is also the prerequisite for the tax-timing layer: Full Expensing is
     new MAIN-rate only and the 50% FYA new SPECIAL-rate only, so neither can
     be sized without it. D-2 built the pool model; this fills it from the
     document where the document actually says.

     E-B10 is subtler than the other validity rows and is treated accordingly.
     A missing split does NOT mean the fixed-value requirement fails - the
     election can still be perfectly good as to quantum in total. What is
     unsafe is the SPLIT, and therefore the timing. So this carries splitRisk
     on an otherwise CAP-ELECT result rather than un-capping the claim, and
     names the re-election action where the window is open.
     ------------------------------------------------------------------------- */
  function rateSplit(s){
    s = s || {};
    var total = s.election_value;
    var mode  = s.election_rate_split;          /* "split" | "single_figure" | null */

    if(mode === "split" && typeof s.election_value_sr === "number" && total > 0){
      var sr = s.election_value_sr / total;
      if(sr < 0) sr = 0;
      if(sr > 1) sr = 1;
      return { stated:true, safe:true, sr:sr,
               special:s.election_value_sr, main:total - s.election_value_sr,
               why:"the election distinguishes special-rate integral features from main-rate fixtures, as CA26850 requires" };
    }

    if(mode === "single_figure")
      return { stated:false, safe:false, sr:null, special:null, main:null,
               why:"the election states a single undifferentiated figure covering integral features and main-rate fixtures together. CA26850 requires the two to be distinguished, so the split is unsafe and the timing of the relief cannot be sized \u2014 even where the fixed-value requirement itself holds" };

    return { stated:false, safe:null, sr:null, special:null, main:null,
             why:"whether the election distinguishes the two pools has not been established" };
  }

  /* Feed D-2's pool model from the document, but ONLY where the election
     covers the fixtures generally. Where it is scoped to a schedule the split
     describes the elected items alone and must not be applied to the whole
     figure. */
  function applyRateSplitToPool(s){
    var rs = rateSplit(s);
    if(!rs.safe) return false;
    if(scopeOf(s).mode !== SCOPE.ALL) return false;
    s.sr_share_lo = rs.sr;
    s.sr_share_hi = rs.sr;
    s.pool_split_basis = CB_POOL.BASIS.MEASURED;
    return true;
  }

  /* EL-C2 - the most an election may fix (s.198(3)), from what is KNOWN. */
  function lawfulMax(s){
    if(CB_CTA.election_value_cut_to_lawful_max !== true || !s) return null;
    var v = s.election_value;
    if(!(typeof v === "number" && isFinite(v) && v > 0)) return null;
    var num = function(x){ return (typeof x === "number" && isFinite(x) && x > 0) ? x : null; };
    var bought = Array.isArray(s.trigger) ? s.trigger.indexOf("purchase") !== -1 : String(s.trigger || "").indexOf("purchase") !== -1;
    var limits = [];
    var cost = num(s.election_seller_cost);
    if(cost !== null) limits.push({ key:"seller_cost", amount:cost, words:"what the seller paid for the fixtures" });
    var price = bought ? num(s.base_amount) : null;
    if(price !== null) limits.push({ key:"price_paid", amount:price, words:"the price you paid" });
    var lowest = null;
    limits.forEach(function(l){ if(lowest === null || l.amount < lowest.amount) lowest = l; });
    return { applied: lowest !== null && v > lowest.amount, to: lowest !== null ? Math.min(v, lowest.amount) : v,
             by: lowest, seller_cost_known: cost !== null, price_known: price !== null };
  }

  /* Row E-B9 - made under the wrong section. */
  function wrongSection(s){
    var sec = section(s);
    if(!sec || !sec.section || !s.election_section) return false;
    if(s.election_section === "unstated" || s.election_section === "unsure") return false;
    return s.election_section !== sec.section;
  }

  function s196Item(s){ var sec = section(s); return sec ? sec.item : null; }

  /* The flag raised when a client does not know whether a s.183 election was
     made on their lease. PHASE 129a, 13 September 2026: one copy here instead
     of five identical ones in the sector flows, so the words cannot drift from
     CB_CTA.lease_premium_not_item9. Off returns exactly the sentence the five
     flows carried; on, it no longer calls a lease item 9. */
  function s183UnknownFlag(){
    return CB_CTA.lease_premium_not_item9
      ? "s.183 election position unknown \u2014 decides whether the fixtures election belongs under s.199 (Table item 5); with no s.183 election, which Table item applies to the lease and whether s.198 is available is not established (a switched position, CB_CTA.lease_premium_not_item9)"
      : "s.183 election position unknown \u2014 decides whether the fixtures election belongs under s.198 (Table item 9) or s.199 (item 5)";
  }

  /* X2 and X4. The heart of C-1. */
  function assess(s){
    s = s || {};
    var doc = s.election_document;

    /* X1 - is an election available on this transaction at all? A document
       cannot be a s.198 election where s.196 Table items 1, 5 and 9 do not
       reach the transaction. Rulebook C row E-A4. */
    var sec = section(s);
    if(sec && sec.available === false)
      return { outcome:OUT.NONE, held:(doc === "held"), missing:[], sectionUnavailable:true,
               section:null, why:sec.why, action:sec.action };

    /* X2 - does a document exist, and do we hold it? */
    if(doc === "no")
      return { outcome:OUT.NONE, held:false, missing:[],
               why:"no election was made \u2014 the position is governed by whichever entitlement branch applies on its own facts" };

    if(doc !== "held")
      return { outcome:OUT.INDET, held:false, missing:[],
               why:"the election notice has not been produced. s.187B(1) puts the burden on the client, so an asserted election is not an election and the claim cannot be sized on it",
               action:"obtain the notice from the conveyancing file or the counterparty\u2019s solicitor" };

    /* X3 - was it notified in time? s.201(1). Rulebook C row E-B2. */
    var inTime = notifiedInTime(s);
    if(inTime === false)
      return { outcome:OUT.NIL, held:true, missing:[],
               why:"notice of the election was given to HMRC more than two years after the acquisition, and no tribunal application was lodged inside that period. s.201(1) means the election has no effect \u2014 however well drafted it is",
               action:"no route remains on the elected fixtures" };
    if(inTime === null)
      s.__election_time_unproven = true;

    /* X4 - is it valid on its face?

       Rulebook B distinguishes two states the first cut collapsed together:
         C2a  the document is held but validity has NOT BEEN TESTED -> INDET
         C2b  the document has been tested and IS invalid            -> LIVE / NIL
       "We have not looked yet" is not "your election is defective". Telling a
       client to remake a document nobody has examined is wrong in substance
       and destroys trust in the output. An absent election_content means the
       checklist was never run; an empty array means it was run and nothing
       was present. */
    if(s.election_content === undefined || s.election_content === null)
      return { outcome:OUT.INDET, held:true, missing:[], scope:scopeOf(s),
               why:"the election notice is held but its validity has not been tested. Six statutory content requirements have to be checked against the document before any figure rests on it",
               action:"run the s.201 content checks against the document \u2014 do not show a capped figure until they pass" };

    var have = s.election_content;
    var missing = [];
    for(var i=0;i<CONTENT.length;i++)
      if(have.indexOf(CONTENT[i].key) === -1) missing.push(CONTENT[i]);

    /* EL-U1 - PHASE 153b, 4 October 2026, Word question 95. Off by default
       (CB_CTA.election_missing_utr_fixable). With it on, a document missing
       ONLY the tax references, once the window is KNOWN to have closed, is
       read as an election with a fixable slip rather than as no election.
       Inside the window, or where the window is not known, nothing changes. */
    var lenient = [];
    if(CB_CTA.election_missing_utr_fixable === true && missing.length === 1 &&
       missing[0].key === "utrs" && windowOpen(s) === false){
      missing = [];
      lenient.push("utrs");
    }

    if(missing.length){
      var win = windowOpen(s);
      var named = missing.map(function(m){ return m.label + " (" + m.prov + ")"; }).join("; ");

      if(win === true)
        return { outcome:OUT.LIVE, held:true, missing:missing,
                 why:"the document is missing " + named + ", so it is not a valid election \u2014 but the two-year window is still open",
                 action:"a fresh valid election may be made. Invalidity inside the window is an opportunity, not a loss: there is nothing to revoke, because there is no election" };

      if(win === false)
        return { outcome:OUT.NIL, held:true, missing:missing,
                 why:"the document is missing " + named + ", so it is not a valid election, and the two-year window has closed",
                 action:"no route remains on these fixtures" };

      return { outcome:OUT.INDET, held:true, missing:missing,
               why:"the document is missing " + named + ", so it is not valid on its face. Whether it can be remade depends on the acquisition date, which the engine does not yet hold",
               action:"establish the acquisition date to test the two-year window" };
    }

    /* Row E-B11 - one election purporting to cover several properties. HMRC's
       stated position is that this has never been acceptable. */
    if(scopeOf(s).multiProperty){
      var winMP = windowOpen(s);
      var msgMP = "the same election is said to cover fixtures at more than one property. The fixtures rules work asset by asset, and HMRC\u2019s stated position is that a single election across a portfolio has never been acceptable";
      if(winMP === true)
        return { outcome:OUT.LIVE, held:true, missing:[], scope:scopeOf(s),
                 why:msgMP, action:"re-elect separately for each property while the two-year window is open" };
      return { outcome:OUT.INDET, held:true, missing:[], scope:scopeOf(s),
               why:msgMP + ", and the window has closed",
               action:"specialist and CTA review \u2014 Rulebook C row E-B11" };
    }

    /* Row E-B9 - complete, but made under the wrong section.
       EL-W1 - PHASE 153b, 4 October 2026, Word question 96. Off by default
       (CB_CTA.election_wrong_section_accepted). With it on, a complete
       election under the wrong label, once the window is KNOWN to have
       closed, is read under the section these facts require: the label is a
       slip. Inside the window, or where it is not known, nothing changes. */
    if(wrongSection(s) && CB_CTA.election_wrong_section_accepted === true && windowOpen(s) === false)
      lenient.push("section");
    else if(wrongSection(s)){
      var win2 = windowOpen(s);
      var right = section(s);
      var msg = "the document is expressed to be made under " + s.election_section
              + ", but on these facts " + right.section + " applies \u2014 " + right.why;
      if(win2 === true)
        return { outcome:OUT.LIVE, held:true, missing:[], section:right.section,
                 why:msg, action:"remake it under the correct section while the two-year window is open" };
      return { outcome:OUT.INDET, held:true, missing:[], section:right.section,
               why:msg + ". Outside the window there is no route to correct it",
               action:"specialist and CTA review \u2014 Rulebook C row E-B9 and open question 3" };
    }

    /* Row E-C5 - a valid election at a de minimis value. Distinguished from
       CAP-ELECT because the client-facing answer is completely different:
       a reasoned negative, not a small figure. */
    if(isNominal(s))
      return { outcome:OUT.NOMINAL, held:true, missing:[], scope:scopeOf(s),
               section:(sec ? sec.section : null), item:(sec ? sec.item : null),
               value:s.election_value,
               terminal: nominalIsTerminal(s) ? nominalTerminal(s) : null,
               why:"the election is valid and states a nominal amount. There is no floor in s.198(3) or s.199(3) \u2014 only a ceiling \u2014 so the figure stands, it is irrevocable, and it binds every subsequent owner through s.185" };

    /* Row E-B10 - the pool split. Does not defeat the FVR; makes the timing
       unsafe. Carried on the result rather than changing the outcome. */
    var rs = rateSplit(s);
    applyRateSplitToPool(s);

    /* EL-C2 - PHASE 153b, 4 October 2026, Word question 98. Off by default
       (CB_CTA.election_value_cut_to_lawful_max). s.198(3): the amount fixed
       may not exceed the smaller of the seller's own cost of the fixtures
       (through the disposal value, s.62) and the price paid. With it on, an
       elected figure above a limit we KNOW is cut down to it and the client is
       told; a limit we do not know cuts nothing and is said to be unchecked
       (N4). `value` is the figure the claim rests on; `value_as_elected` is
       the figure on the document. */
    var cut = lawfulMax(s);

    return { outcome:OUT.CAP_ELECT, held:true, missing:[], scope:scopeOf(s),
             lenient:lenient, value_as_elected:s.election_value, cut:cut,
             rateSplit:rs, splitRisk:(rs.safe === false),
             splitAction:(rs.safe === false
               ? (windowOpen(s) === true
                   ? "re-elect with the two pools distinguished while the two-year window is open \u2014 the quantum is not at risk, the timing and the CA26850 position are"
                   : "the window has closed, so the split cannot be corrected by re-election. The elected total stands; the allocation between pools goes to the surveyor and the CTA")
               : null),
             section:(sec ? sec.section : null), item:(sec ? sec.item : null),
             value:(cut && cut.applied ? cut.to : s.election_value),
             why:"the election is complete on its face against all six statutory content requirements"
                 + (lenient.indexOf("utrs") !== -1 ? " but one: it has no tax references, which on a switched reading (Word question 95) is a slip that can be put right with HMRC rather than a reason it is not an election" : "")
                 + (lenient.indexOf("section") !== -1 ? ". It is labelled " + s.election_section + ", but on a switched reading (Word question 96) it is read under " + sec.section + ", which these facts require, because it meets that section\u2019s rules" : "")
                 + (sec && sec.section ? ", and is made under the section these facts require (" + sec.section + ", " + sec.why + ")" : "") };
  }

  /* C-6 - cap only what the election actually covers.

     LISTED  the elected figure binds the items it names and NOTHING ELSE, so
             the floor is the elected figure and the ceiling stays at the band.
             That is deliberately wide: without the schedule we cannot size the
             split, and narrowing it would write off unelected fixtures.
     ALL     a general description covering the fixtures generally - the cap
             applies across the range, which is the old behaviour, now actually
             justified rather than assumed.
     UNCLEAR conservative (treated as ALL) but flagged, because obtaining the
             schedule can only ever increase the claim from here. */
  function scopedCap(el, lo, hi, A, flag){
    var v = el.value || 0;

    /* C-8 - row E-B10. */
    if(el.splitRisk){
      A && A.push("the election puts one figure on the fixtures without separating the integral features from the rest \u2014 that does not change how much you can claim, but it does mean we cannot yet say how quickly the relief comes through");
      flag && flag("ELECTION HAS NO POOL SPLIT (CA26850, row E-B10) \u2014 " + (el.splitAction || ""));
    }
    var mode = (el.scope && el.scope.mode) || SCOPE.UNCLEAR;

    if(mode === SCOPE.LISTED){
      A && A.push("the election lists specific items, so it fixes the value of those items and no others \u2014 fixtures it does not mention are assessed on their own facts");
      flag && flag("Election scoped to a schedule \u2014 obtain the list so the unelected fixtures can be sized separately (CA26850, asset by asset)");
      return [Math.max(v, 0), Math.max(hi, v)];
    }

    if(mode === SCOPE.UNCLEAR)
      flag && flag("Election scope unclear \u2014 read the schedule. If it names specific items, fixtures outside that list are not capped by it and the claim may be larger");

    A && A.push("your claim on the fixtures the election covers is capped at the elected figure");
    return [Math.min(lo, v), Math.min(hi, v)];
  }

  /* -------------------------------------------------------------------------
     s.203 - the three-month notification duty.  Board item C-7 (12840953135).

     Where an election is made, or where s.200(4) has rewritten an earlier one
     downwards, a return ALREADY FILED may have become incorrect as a result.
     s.203 requires notice to HMRC within THREE MONTHS of becoming aware.
     Penalties under TMA 1970 s.98.

     This duty runs against OUR OWN CLIENT and our work is what triggers it.
     The clock starts when the client becomes aware - in practice, when our
     report is issued. The report pack carries this as a named section
     (Report Pack section 4.3), never as small print.

     Caprebate does not make the notification. The client does - through
     their accountant or tax adviser where one is engaged, otherwise the
     client themselves (engagement letter clause 1; wording corrected
     14 September 2026, Phase 132). This function establishes the POSITION only.
     ------------------------------------------------------------------------- */
  function s203Position(s, el){
    var elected = el && (el.outcome === OUT.CAP_ELECT || el.outcome === OUT.NOMINAL);
    var reduced = !!(s && s.later_election_in_chain === "yes");   /* s.200(4) */

    if(!elected && !reduced)
      return { required:false, position:"no_election_identified",
               statement:"No election affecting a filed return was identified, so no notification under s.203 appears to be required." };

    if(s && s.return_in_time === true && !reduced)
      return { required:false, position:"return_being_amended",
               statement:"The affected return is still open and is being amended, so the correction is made through the amendment rather than by a s.203 notice. Confirm with whoever signs the filing position \u2014 the client\u2019s accountant or tax adviser, or the client if there is neither \u2014 that no earlier closed period is affected." };

    return { required:null, position:"notification_may_be_required",
             trigger: reduced ? "a later election in the chain has reduced an earlier one under s.200(4)"
                              : "an election has been identified that fixes the qualifying expenditure on the fixtures",
             statement:"A return already filed may have become incorrect as a result. s.203 requires notice to HMRC within three months of becoming aware, and awareness runs from the date this report is issued. The notification is made by the client — through their accountant or tax adviser where one is engaged; otherwise the client is responsible for making it. Penalties for failure arise under TMA 1970 s.98.",
             action:"Confirm with whoever signs the filing position \u2014 the client\u2019s accountant or tax adviser, or the client if there is neither \u2014 which filed periods are affected, and diary the three months from the issue date of the report." };
  }

  /* Apply the assessment to the qualifying-expenditure range. */
  function applyCap(el, lo, hi, A, flag){
    switch(el.outcome){

      case OUT.CAP_ELECT:
        /* PHASE 153b - the switched readings say so, every time they act. */
        if(el.lenient && el.lenient.indexOf("utrs") !== -1){
          A && A.push("the election has no tax references, but everything else it needs is there and the window to remake it has closed \u2014 it has been treated as a valid election with a slip to put right with HMRC");
          flag && flag("ELECTION WITHOUT TAX REFERENCES TREATED AS VALID (EL-U1) \u2014 a SWITCHED position (CB_CTA.election_missing_utr_fixable) that stands only if Word question 95 is answered that way. Check the parties, the property and the value can all be identified from the document, and put the references right with HMRC.");
        }
        if(el.lenient && el.lenient.indexOf("section") !== -1){
          A && A.push("the election names the wrong section of the law, but it meets every rule of the right one, so it has been read under the right one");
          flag && flag("WRONGLY LABELLED ELECTION TREATED AS VALID (EL-W1) \u2014 a SWITCHED position (CB_CTA.election_wrong_section_accepted) that stands only if Word question 96 is answered that way. Check the document meets every requirement of the section these facts require.");
        }
        if(el.cut && el.cut.applied){
          A && A.push("the election states \u00a3" + Math.round(el.value_as_elected).toLocaleString("en-GB") + ", which is more than the law lets it fix: it cannot be more than " + el.cut.by.words + " (\u00a3" + Math.round(el.cut.to).toLocaleString("en-GB") + "), so your claim on these fixtures is limited to that");
          flag && flag("ELECTED VALUE CUT DOWN (EL-C2) \u2014 the election states \u00a3" + Math.round(el.value_as_elected).toLocaleString("en-GB") + ", above " + el.cut.by.words + "; the claim uses \u00a3" + Math.round(el.cut.to).toLocaleString("en-GB") + " (s.198(3)). A SWITCHED position (CB_CTA.election_value_cut_to_lawful_max) that stands only if Word question 98 is answered that way.");
        } else if(el.cut && !el.cut.seller_cost_known){
          flag && flag("Elected value not checked against what the seller paid for the fixtures (EL-C2) \u2014 that figure is not known, so the election\u2019s amount has not been tested against it. It is not assumed to pass.");
        }
        if(el.value > 0) return scopedCap(el, lo, hi, A, flag);
        flag && flag("Election valid on its face but no amount captured \u2014 read the figure off the document");
        return [0, hi];

      case OUT.NOMINAL:
        A && A.push("the election fixed a nominal figure, which is valid and irrevocable \u2014 the relief on the fixtures it covers has already been taken by earlier owners");
        flag && flag("NOMINAL ELECTION \u2014 reasoned negative on the elected fixtures. Assess items outside its scope on their own facts, plus the client\u2019s own s.25 installation spend");
        return scopedCap(el, lo, hi, A, flag);

      case OUT.NIL:
        A && A.push("the election document does not meet the statutory content requirements and the window to replace it has closed \u2014 the fixtures it covers are nil");
        flag && flag("Invalid election, window closed \u2014 nil on the elected fixtures. " + el.why);
        return [0, 0];

      case OUT.LIVE:
        /* NOT capped by a document that is not an election. But the figure
           now assumes a fresh election gets made, and that has to be said. */
        A && A.push("the election document is defective, but the two-year window is still open \u2014 the figure above assumes a valid election is made in time");
        flag && flag("LIVE OPPORTUNITY \u2014 defective election, window open. " + (el.action || ""));
        return [lo, hi];

      case OUT.NONE:
        if(el.sectionUnavailable){
          A && A.push("no capital allowances election was available on this transaction, because it was not at market value \u2014 the fixtures value is settled through the district valuer instead");
          flag && flag("No election available (s.196 Table items 2/3) \u2014 district valuer route. " + (el.action || ""));
        }
        return [lo, hi];

      default: /* INDET */
        A && A.push("without the election notice the cap cannot be sized, so the bottom of the range is shown as nil");
        flag && flag("Election position unproven \u2014 " + el.why);
        return [0, hi];
    }
  }

  return { OUT:OUT, CONTENT:CONTENT, assess:assess, applyCap:applyCap,
           windowOpen:windowOpen, section:section,
           notifiedInTime:notifiedInTime, electionDeadline:electionDeadline,
           wrongSection:wrongSection, s196Item:s196Item, s183UnknownFlag:s183UnknownFlag,
           lawfulMax:lawfulMax,
           rateSplit:rateSplit, applyRateSplitToPool:applyRateSplitToPool,
           s203Position:s203Position,
           SCOPE:SCOPE, scopeOf:scopeOf, scopedCap:scopedCap,
           nominalIsTerminal:nominalIsTerminal,
           isNominal:isNominal, nominalTerminal:nominalTerminal,
           NOMINAL_ABSOLUTE:NOMINAL_ABSOLUTE, NOMINAL_FRACTION:NOMINAL_FRACTION };
})();


/* ---------------------------------------------------------------------------
   CB_JURIS — which part of the UK, and what that costs us.   Phase 64.
   Board item 12878920167.

   Lakhbir's answer to the Scotland question was "yes we serve Scotland and
   also Northern Ireland". That reads as a marketing decision and is an
   engineering one. Capital allowances are a UK-wide tax, so the RELIEF
   travels. Almost nothing we derive it from does.

   THREE DEFECTS THIS MODULE CLOSES:

   1. THE ENGINE NEVER ASKED. Only three of the five sectors had a nation
      question at all (care_homes Q1a, gp G1b, private_hospital H1b), and
      dental and supported_living READ `s.is_scotland` at their rateKey line
      while never setting it. A Scottish sole-trader dentist was therefore
      valued silently at rUK income-tax rates — 45% where the answer is 48%,
      and wrong in both directions across six Scottish bands against four.

   2. IT ASKED THE WRONG PEOPLE. Where the question existed it carried
      showIf: unincorporated-only, because it was built as a RATES question.
      Nation is also a SOURCING question: HM Land Registry does not cover
      Scotland or Northern Ireland, and the condensed journey derives purchase
      price and date from it. A company needs asking as much as a partnership.

   3. THE SITE OVERCLAIMED. Nothing on the marketing page or in the flow said
      which parts of the UK we are actually set up to serve. An overclaim
      about our own coverage is the same class of defect as an overclaim in a
      report, so until the sequencing decision is taken the answer is the one
      we can stand behind: England and Wales.

   THE SERVED SET IS ONE LINE. `SERVED` below is the whole switch. It is not a
   CTA switch — no tax position turns on it, it is a statement about our own
   operational coverage — so it is Lakhbir's to flip, not the adviser's. When
   the Phase 64 sequencing decision is taken, flip the flag and the site copy
   at #coverage together; nothing else needs touching.

   SOURCES is the jurisdiction matrix in code, so that the day a nation is
   switched on the engine already knows what it cannot derive there rather
   than discovering it in front of a client.
   --------------------------------------------------------------------------- */
var CB_JURIS = (function(){

  /* The operational coverage decision. Phase 64: England and Wales.
     Scotland and Northern Ireland are OFF pending the sequencing decision. */
  var SERVED = { england:true, wales:true, scotland:false, ni:false };

  var LABEL = { england:"England", wales:"Wales",
                scotland:"Scotland", ni:"Northern Ireland" };

  /* Per-nation data dependencies. null means NO EQUIVALENT EXISTS — the field
     falls back to a client answer and can never carry a register-grade
     provenance. "manual" means a register exists but only as a web search
     with no bulk or API route, so it is a human lookup, not a derivation. */
  var SOURCES = {
    england: {
      price_paid:"HMLR_PPD",  title:"HMLR_TITLE", epc:"EPC",
      rating:"VOA",           regulator_social:"CQC", regulator_health:"CQC",
      planning:"PLANNING",    company:"CH_COMPANY"
    },
    wales: {
      price_paid:"HMLR_PPD",  title:"HMLR_TITLE", epc:"EPC",
      rating:"VOA",           regulator_social:"CIW", regulator_health:"manual",
      planning:"PLANNING",    company:"CH_COMPANY"
    },
    scotland: {
      price_paid:null,        title:"ROS_SCOTLIS", epc:"EPC_SCOTLAND",
      rating:"SAA",           regulator_social:"CARE_INSPECTORATE",
      regulator_health:"manual",
      planning:"manual",      company:"CH_COMPANY"
    },
    ni: {
      price_paid:null,        title:"LRNI", epc:"EPC_NI",
      rating:"LPSNI",         regulator_social:"RQIA", regulator_health:"RQIA",
      planning:"manual",      company:"CH_COMPANY"
    }
  };

  /* The acquisition cost the client is asked to add to the base under s.562 is
     a transaction tax, and it is not the same tax in all four nations. We do
     not COMPUTE it — it is an input — but asking a Scottish client what SDLT
     they paid produces a true and useless answer. */
  var TRANSACTION_TAX = {
    england:"SDLT", ni:"SDLT", wales:"LTT", scotland:"LBTT"
  };

  function served(n){ return SERVED[n] === true; }

  function servedNames(){
    var out = [];
    for(var k in SERVED){ if(SERVED[k]) out.push(LABEL[k]); }
    return out;
  }

  /* "England and Wales" / "England, Wales and Scotland" — for site copy and
     for the referral screen, so the two can never drift apart. */
  function servedPhrase(){
    var n = servedNames();
    if(n.length === 0) return "no part of the UK";
    if(n.length === 1) return n[0];
    return n.slice(0, -1).join(", ") + " and " + n[n.length - 1];
  }

  function unservedNames(){
    var out = [];
    for(var k in SERVED){ if(!SERVED[k]) out.push(LABEL[k]); }
    return out;
  }

  function transactionTax(n){ return TRANSACTION_TAX[n] || "SDLT"; }

  function sources(n){ return SOURCES[n] || null; }

  /* Fields this nation cannot derive from a register at all. Used to state the
     consequence plainly rather than leaving the client to find it. */
  function missingDerivations(n){
    var s = SOURCES[n], out = [];
    if(!s) return out;
    if(!s.price_paid) out.push("purchase price and completion date");
    if(s.regulator_health === "manual") out.push("the healthcare regulator's register");
    if(s.planning === "manual") out.push("planning history");
    return out;
  }

  /* The referral shown to a client in a nation we do not yet serve. It is a
     ROUTE, not a refusal: the relief exists there and the claim is real, we
     are simply not set up to derive it automatically yet. */
  function outOfScopeTerminal(n){
    var missing = missingDerivations(n);
    return {
      type:"ref",
      code:"Outside our current coverage — " + LABEL[n],
      title:"We can't run this assessment for " + LABEL[n] + " yet",
      msg:"Capital allowances are a UK-wide tax, so the relief you're asking " +
          "about is just as available in " + LABEL[n] + " as anywhere else — " +
          "this is a limit on our tool, not on your claim. This assessment is " +
          "currently set up for " + servedPhrase() + ", because the property " +
          "and regulatory registers it reads from (" +
          (missing.length ? missing.join(", ") : "several of the sources it relies on") +
          ") are held by different bodies in " + LABEL[n] + " and we have not " +
          "yet connected them. Giving you a number built on sources we haven't " +
          "verified would be worse than telling you this.",
      pivot:"Leave your details and we'll handle a " + LABEL[n] + " claim the " +
            "manual way — the same survey and the same apportionment, without " +
            "the automated pre-diligence step."
    };
  }

  /* The one nation question, shared by all five sectors.
     cfg: { id, group, ask, help, prefill }
     Asked of EVERY claimant — companies included — because the answer drives
     sourcing, not only rates. */
  function question(cfg){
    return {
      id: cfg.id,
      group: cfg.group,
      type: "single",
      ask: cfg.ask || "Which part of the UK is the property in?",
      help: cfg.help ||
        "This sets two things: which income-tax rates apply if you're taxed " +
        "as an individual (Scotland's differ), and which property and " +
        "regulatory registers we can read to fill answers in for you.",
      opts: [["england","England"],["wales","Wales"],
             ["scotland","Scotland"],["ni","Northern Ireland"]],
      prefill: cfg.prefill || "the property postcode",
      onSet: function(s, v){
        s.nation = v;
        s.is_scotland = (v === "scotland");
        s.transaction_tax = transactionTax(v);
        if(!served(v)) return;                       /* the gate handles these */
        var missing = missingDerivations(v);
        if(missing.length)
          s.assumptions.push(
            LABEL[v] + " — " + missing.join(" and ") +
            " cannot be derived from a register here and rest on your own " +
            "figures until documents are supplied");
        /* TIED TO THE STAMP DUTY SWITCH. Phase 129, 12 September 2026 (item
           12975610449). This used to say, to every client outside England,
           that "acquisition costs added to the base under s.562 are LTT /
           LBTT" - while CB_CTA.transaction_tax_in_base was off and nothing was
           added. Now the sentence says what the engine does: off, the tax is
           named and said NOT to be added; on, it is named as what is added. */
        if(v !== "england")
          s.assumptions.push(CB_CTA.transaction_tax_in_base
            ? LABEL[v] + " — on a purchase, the tax added to the figure the " +
              "claim is apportioned from (s.562) is " + transactionTax(v) +
              ", not SDLT"
            : LABEL[v] + " — the tax paid on buying property here is " +
              transactionTax(v) + ", not SDLT, and this estimate does not add " +
              "it to the figure the claim is apportioned from");
      },
      gate: function(s){
        return served(s.nation) ? null : outOfScopeTerminal(s.nation);
      }
    };
  }

  return {
    SERVED:SERVED, LABEL:LABEL, SOURCES:SOURCES,
    served:served, servedNames:servedNames, servedPhrase:servedPhrase,
    unservedNames:unservedNames, transactionTax:transactionTax,
    sources:sources, missingDerivations:missingDerivations,
    outOfScopeTerminal:outOfScopeTerminal, question:question
  };
})();


/* ---------------------------------------------------------------------------
   CB_RATES — the single rate table.   Board item LEG-E1 (12804368579).

   DEFECT FIXED: MARGINAL_RATE and RATE_BASIS were declared FIVE TIMES, once
   per sector IIFE, and the basis dates had already drifted apart - three
   modules said "14 June 2026" and one said "11 June 2026". Five copies of a
   constant is five chances to be wrong, and it had already happened.

   SOURCE OF TRUTH: Rulebook I, "Rates and Reliefs Table with Basis Dates"
   (v1, 24 August 2026, awaiting CTA review) - board item 12830060773.
   Rulebook I rule 7.1: no engine, model, report template or marketing asset
   may state a rate that is not in that table. This module is the only place
   this application states one.
   --------------------------------------------------------------------------- */

/* SOURCE ATTRIBUTION for pre-filled rates (Phase 4a - Item 2).
   Every rate displayed to the user must cite its source: edition, section, page.
   This object maps rate types to their source metadata. */
var SOURCE_METADATA = {
  corp_tax_19pct: { edition:"Rulebook I v1 (24 Aug 2026)", section:"Rates & Reliefs Table", page:"per Corporations Tax Act s.19", adjustment:"small profits rate <£50k" },
  corp_tax_265pct: { edition:"Rulebook I v1 (24 Aug 2026)", section:"Rates & Reliefs Table", page:"per Corporations Tax Act", adjustment:"effective marginal rate £50k–£250k" },
  corp_tax_25pct: { edition:"Rulebook I v1 (24 Aug 2026)", section:"Rates & Reliefs Table", page:"per Corporations Tax Act", adjustment:"main rate >£250k" },
  income_tax_20pct: { edition:"Rulebook I v1 (24 Aug 2026)", section:"Rates & Reliefs Table", page:"per Income Tax Act 2007", adjustment:"basic rate (rUK)" },
  income_tax_45pct: { edition:"Rulebook I v1 (24 Aug 2026)", section:"Rates & Reliefs Table", page:"per Income Tax Act 2007", adjustment:"additional rate (rUK)" },
  scotland_19pct: { edition:"Rulebook I v1 (24 Aug 2026), gov.scot income tax guidance", section:"Rates & Reliefs Table", page:"per Scottish Income Tax Act 2007", adjustment:"starter rate (Scotland)" },
  scotland_48pct: { edition:"Rulebook I v1 (24 Aug 2026), gov.scot income tax guidance (2024-25+)", section:"Rates & Reliefs Table", page:"per Scottish Income Tax Act 2007", adjustment:"top rate (Scotland, 2024-25 onward)" },
  aia_100pct: { edition:"Rulebook I v1 (24 Aug 2026)", section:"Capital Allowances Section", page:"per CAA 2001 s.51A", adjustment:"Annual Investment Allowance" },
  aia_1m_limit: { edition:"Rulebook I v1 (24 Aug 2026)", section:"Capital Allowances Section", page:"per CAA 2001 s.51A", adjustment:"AIA limit" },
  fya_50pct: { edition:"Rulebook I v1 (24 Aug 2026)", section:"Capital Allowances Section", page:"per CAA 2001 s.52", adjustment:"First Year Allowance (50%)" },
  wda_18pct: { edition:"Rulebook I v1 (24 Aug 2026)", section:"Capital Allowances Section", page:"per CAA 2001 s.56", adjustment:"main pool WDA (2012-2026)" },
  wda_14pct: { edition:"Rulebook I v1 (24 Aug 2026)", section:"Capital Allowances Section", page:"per CAA 2001 s.56", adjustment:"main pool WDA (from 2026)" },
  wda_6pct: { edition:"Rulebook I v1 (24 Aug 2026)", section:"Capital Allowances Section", page:"per CAA 2001 s.56", adjustment:"special rate pool WDA" }
};

function formatSourceAttribution(sourceKey){
  if(!sourceKey || !SOURCE_METADATA[sourceKey]) return '';
  const s = SOURCE_METADATA[sourceKey];
  return ' <span class="source-attr" title="'+s.edition+'">(' + s.adjustment + ' — ' + s.page + ')</span>';
}

/* ---------------------------------------------------------------------------
   CB_ACQ — the transaction tax paid on an acquisition, and whether it sits
   INSIDE the consideration that gets apportioned under CAA 2001 s.562.

   Board item 12975610449.   Phase 96, 7 September 2026.
   ELEVENTH CB_CTA SWITCH: CB_CTA.transaction_tax_in_base.   DEFAULT FALSE.

   WHAT THIS MODULE DOES, AND WHAT IT REFUSES TO DO
     It adds a number the CLIENT STATED to the base. It never computes a
     transaction tax, never estimates one from the price, and never assumes
     one was paid. An unknown adds nothing - the same discipline CB_S187A
     calls "unknown is not a branch" and CB_BENEFIT calls "unknown never
     grants an acceleration". Here: unknown never enlarges a claim.

   WHY IT SITS AHEAD OF THE GRANT AND CONTRIBUTION STRIPS
     Every sector engine calls addToBase on the first line of Stage 1, before
     the grant fraction and any landlord contribution come off. That is
     deliberate. The transaction tax is paid ON the consideration, so whatever
     proportion of the consideration was grant-funded, the same proportion of
     the tax follows it out. Adding the tax AFTER the strips would leave a
     grant-funded purchase claiming tax on money it did not spend.

   THE NAME OF THE TAX IS NOT "SDLT"
     It is SDLT in England and Northern Ireland, LTT in Wales and LBTT in
     Scotland, and CB_JURIS already holds all four. Everything this module
     puts in front of a client goes through CB_JURIS.transactionTax(s.nation),
     which falls back to SDLT only where no nation has been captured at all.

   THE CONTRADICTION THIS SWITCH SURFACES is written out in full on the
   switch itself in CB_CTA above. In one line: the engine does not add
   acquisition costs to the base, and CB_JURIS already tells every client
   outside England that acquisition costs ARE added. Both cannot stay.
   --------------------------------------------------------------------------- */
var CB_ACQ = (function(){

  function isPurchase(s){
    if(!s || !s.trigger) return false;
    return Array.isArray(s.trigger) ? s.trigger.indexOf("purchase") !== -1
                                    : String(s.trigger).indexOf("purchase") !== -1;
  }

  function taxName(s){ return CB_JURIS.transactionTax(s && s.nation); }

  function amountPaid(s){
    var v = s && s.transaction_tax_paid;
    return (typeof v === "number" && isFinite(v) && v > 0) ? v : 0;
  }

  function money(n){ return "\u00a3" + Math.round(n).toLocaleString("en-GB"); }

  /* LF-1, Phase 129. Legal and other incidental costs DIRECTLY ATTRIBUTABLE to
     acquiring the property and capital in nature - the question asks for that
     figure and no other, because not every cost incurred around a purchase
     follows it in. Same discipline as the tax: stated, or nothing. */
  function legalFeesPaid(s){
    var v = s && s.acquisition_legal_fees_paid;
    return (typeof v === "number" && isFinite(v) && v > 0) ? v : 0;
  }

  /* Returns the base UNCHANGED unless, for each addition, all three of these
     hold: its switch is on, the event is a purchase, and the client actually
     stated a figure. The two switches are independent: either can ship alone. */
  function addToBase(s, base, A, flag){
    if(!CB_CTA.transaction_tax_in_base && !CB_CTA.legal_fees_in_base) return base;
    if(!isPurchase(s)) return base;
    var out = base;
    if(CB_CTA.transaction_tax_in_base){
      var paid = amountPaid(s);
      if(paid <= 0){
        if(A) A.push("the " + taxName(s) + " paid on the purchase would be added to the figure the claim is apportioned from, but no amount was given \u2014 so nothing has been added and the figure below is the lower of the two possibilities");
      } else {
        if(A) A.push(taxName(s) + " of " + money(paid) + " paid on the purchase has been ADDED to the figure the claim is apportioned from (s.562). This is a SWITCHED position (CB_CTA.transaction_tax_in_base) and stands only if a chartered tax adviser has answered it that way");
        if(flag) flag("TRANSACTION TAX INSIDE THE APPORTIONABLE BASE (item 12975610449) \u2014 " + taxName(s) + " of " + money(paid) + " has been added to the base before apportionment. This is a SWITCHED position; evidence the figure against the filed return before relying on it.");
        out += paid;
      }
    }
    if(CB_CTA.legal_fees_in_base){
      var fees = legalFeesPaid(s);
      if(fees <= 0){
        if(A) A.push("legal and other costs of acquiring the property would be added to the figure the claim is apportioned from, but no amount was given \u2014 so nothing has been added");
      } else {
        if(A) A.push("legal and other costs of " + money(fees) + " directly attributable to acquiring the property have been ADDED to the figure the claim is apportioned from (s.562). This is a SWITCHED position (CB_CTA.legal_fees_in_base) and stands only if a chartered tax adviser has answered it that way");
        if(flag) flag("ACQUISITION COSTS INSIDE THE APPORTIONABLE BASE (item 12975610449, second half) \u2014 " + money(fees) + " of legal and incidental acquisition costs has been added to the base before apportionment. This is a SWITCHED position; evidence each cost as capital and directly attributable to the acquisition before relying on it.");
        out += fees;
      }
    }
    return out;
  }

  return { isPurchase:isPurchase, taxName:taxName, amountPaid:amountPaid,
           legalFeesPaid:legalFeesPaid, addToBase:addToBase };
})();


var CB_RATES = (function(){

  /* Rulebook I verification date. Rule 7.4: treat as stale after the next
     Budget until re-checked against the cited sources. */
  var BASIS  = "24 August 2026";
  var SOURCE = "Rulebook I (v1, awaiting CTA review)";

  /* Marginal rates used to value a claim. Rulebook I section 6.

     COMPANY: 19% small profits rate under GBP 50,000; 25% main rate over
     GBP 250,000; and an EFFECTIVE MARGINAL RATE OF 26.5% between the two
     limits, derived from the main rate and the 3/200 standard fraction.
     26.5% is the top of the range because it is the highest rate a company
     actually faces, and Rulebook I finding I-11 records it as "the figure the
     drifted copies most often got wrong". The old copies all said 19-25%.

     UNINCORPORATED rUK: 20 / 40 / 45. Rulebook I finding I-12 also records a
     60% EFFECTIVE band between GBP 100,000 and GBP 125,140, caused by the
     personal-allowance taper. That band is NOT modelled here: Rulebook I open
     question I-Q2 asks the CTA whether to model it explicitly or to present a
     conservative 45% and treat the excess as upside. Until that is answered
     the engine takes the conservative option and says so.

     SCOTLAND: verified 25 August 2026 against gov.uk /scottish-income-tax and
     gov.scot "Scottish Income Tax: rates and bands", cross-checked. Issued as
     the Rulebook I addendum on board item 12889350666.

     The pre-consolidation engine said [0.21, 0.48]. BOTH ENDS WERE WRONG:
       - the floor is the STARTER rate 19%, not the intermediate 21%. 21% is
         Scotland's third band, not its lowest marginal rate;
       - 48% is right only from 2024-25. It was 47% in 2023-24 and 46% in
         2022-23, so any claim amending an earlier year was overstated. */
  /* MARGINAL_RATE — source_attr mapping for Phase 4b display:
     Tax rates used to calculate relief value. Displayed in results screen tax relief calculation.
     UPDATE: Add source attribution to each rate in results output:
     - company [0.19, 0.265] — corp_tax_19pct, corp_tax_265pct
     - uninc_ruk [0.20, 0.45] — income_tax_20pct, income_tax_45pct
     - uninc_scot [0.19, 0.48] — scotland_19pct, scotland_48pct
     Reference: Rulebook I v1 (24 Aug 2026) per CAA 2001 + Tax Acts */
  var MARGINAL_RATE = {
    company:    [0.19, 0.265],
    uninc_ruk:  [0.20, 0.45],
    uninc_scot: [0.19, 0.48]
  };

  var UNVERIFIED = {};   /* nothing outstanding */

  /* Rule 7.2: a retrospective claim uses the rate in force for each period,
     not today's rate. Scotland has moved more than rUK, so a per-year table
     is the only safe way to value an amended earlier year.

     Note Scotland has SIX bands from 2024-25 and five before that - the
     Advanced rate was introduced in 2024-25. A two-value [lo, hi] range is a
     simplification; bands[] carries the real structure. */
  var SCOTLAND_BY_YEAR = {
    "2026-27": { lo:0.19, hi:0.48, bands:[
      ["starter",0.19,12571,16537], ["basic",0.20,16538,29526],
      ["intermediate",0.21,29527,43662], ["higher",0.42,43663,75000],
      ["advanced",0.45,75001,125140], ["top",0.48,125141,null]] },
    "2025-26": { lo:0.19, hi:0.48, bands:[
      ["starter",0.19,12571,15397], ["basic",0.20,15398,27491],
      ["intermediate",0.21,27492,43662], ["higher",0.42,43663,75000],
      ["advanced",0.45,75001,125140], ["top",0.48,125141,null]] },
    "2024-25": { lo:0.19, hi:0.48, bands:[
      ["starter",0.19,12571,14876], ["basic",0.20,14877,26561],
      ["intermediate",0.21,26562,43662], ["higher",0.42,43663,75000],
      ["advanced",0.45,75001,125140], ["top",0.48,125141,null]] },
    "2023-24": { lo:0.19, hi:0.47, bands:[
      ["starter",0.19,12571,14732], ["basic",0.20,14733,25688],
      ["intermediate",0.21,25689,43662], ["higher",0.42,43663,125140],
      ["top",0.47,125141,null]] },
    "2022-23": { lo:0.19, hi:0.46, bands:[
      ["starter",0.19,12571,14732], ["basic",0.20,14733,25688],
      ["intermediate",0.21,25689,43662], ["higher",0.41,43663,150000],
      ["top",0.46,150001,null]] }
  };

  /* The personal allowance is RESERVED - it is withdrawn UK-wide at GBP 1 for
     every GBP 2 above GBP 100,000, so it tapers to nil at GBP 125,140 in
     Scotland exactly as in rUK. But the income in that zone is taxed at the
     SCOTTISH marginal rate, so the effective rate is higher than the rUK 60%
     Rulebook I finding I-12 records.

     Same method as Rulebook I uses for rUK (marginal rate x 1.5):
       2024-25 onward   advanced 45%  ->  67.5%
       2023-24          higher   42%  ->  63.0%
       2022-23          higher   41%  ->  61.5%

     67.5% is the highest effective marginal rate anywhere in the UK, and it
     lands on exactly the client Caprebate sells to - a Scottish GP partner
     or dental principal drawing in the six figures. */
  function taperBandRate(year){
    var y = SCOTLAND_BY_YEAR[year] || SCOTLAND_BY_YEAR["2026-27"];
    for(var i=0;i<y.bands.length;i++){
      var b = y.bands[i];
      if(100000 >= b[2] && (b[3] === null || 100000 <= b[3])) return b[1] * 1.5;
    }
    return null;
  }

  /* Rule 7.2 accessor. Falls back to the current year where none is given. */
  function rangeForYear(key, taxYear){
    if(key === "uninc_scot" && taxYear && SCOTLAND_BY_YEAR[taxYear])
      return [SCOTLAND_BY_YEAR[taxYear].lo, SCOTLAND_BY_YEAR[taxYear].hi];
    return rangeFor(key);
  }

  /* Writing-down allowances. Rulebook I section 1. NOT constants any more -
     the main pool changed from 18% to 14% for chargeable periods beginning on
     or after 1 April 2026 (CT) / 6 April 2026 (IT), and a period straddling
     that date takes a day-count hybrid (CA23222). Exposed here so nothing
     downstream re-asserts 18%. */
  /* WDA (Writing Down Allowance) — source_attr mapping for Phase 4b display:
     Annual wear-and-tear allowances on different asset pools. Displayed in timing/relief screens.
     UPDATE: Add source attribution when WDA rates are shown:
     - main_from_2026: 0.14 → wda_14pct (when 2026+ used)
     - main_2012_to_2026: 0.18 → wda_18pct (when prior years used)
     - special: 0.06 → wda_6pct (special-rate pool)
     Reference: Rulebook I v1 (24 Aug 2026) per CAA 2001 s.56 */
  var WDA = { main_from_2026:0.14, main_2012_to_2026:0.18, special:0.06 };

  /* FIRST-YEAR RELIEFS. Rulebook I sections 2 and 3, findings I-4 and I-6, plus
     the new s.45U 40% allowance recorded at I section 3.1.

     ADDED PHASE 77 (board item 12966924106) AND ADDED HERE FOR ONE REASON:
     Rulebook I rule 7.1 says no engine, model, report template or marketing
     asset may state a rate that is not in this table, and this module is the
     only place this application states one. The realised-benefit model needs
     these four numbers. Restating them inside that module would have been the
     five-copies-of-a-constant defect LEG-E1 was raised to fix, one phase after
     it was fixed. So they live here.

     They are RATES, not entitlements. Nothing in this object says any client
     may have any of them - CB_BENEFIT decides that from facts the engine has
     actually established, and today it establishes none of them. */
  var FIRST_YEAR = {
    aia:            1.00,      /* CAA 2001 s.51A - 100%, either pool, allocable */
    aia_limit:      1000000,   /* s.51A, permanent from 1 Jan 2019, annual, shared across a group */
    full_expensing: 1.00,      /* main-rate only, COMPANIES ONLY, from 1 Apr 2023 - CA23174AA */
    fya_special:    0.50,      /* special-rate only, COMPANIES ONLY, from 1 Apr 2023 - CA23174AA */
    fya_new:        0.40       /* main-rate only, BOTH CT and IT, expenditure incurred on or
                                  after 1 Jan 2026 - CAA 2001 s.45U (FA 2026), CA23195A.
                                  Rulebook I question I-Q1 asks the CTA to confirm the
                                  unincorporated availability; the rate itself is not in doubt. */
  };

  /* The date from which fya_new can be incurred. Rulebook I section 3.1, and
     the s.12 trap: pre-commencement expenditure deemed incurred on the first
     day of the qualifying activity does NOT get the benefit of that deeming
     here - it must actually have been incurred on or after this date. */
  var FYA_NEW_FROM = "2026-01-01";
  var FE_FROM      = "2023-04-01";   /* full expensing and the 50% FYA */

  var CHANGE_DATE = { ct:"2026-04-01", it:"2026-04-06" };

  /* PHASE 159e, 9-10 OCTOBER 2026 (C13): THE RATES BY DATE. The stress test of
     9 October 2026 found a special rate pool written down at 6% in a 2018 period
     (8% until April 2019) and a main pool at 18% before April 2012 (20%). Each
     rate is now read from its own dated table, Rulebook I section 1 (the table
     at its lines 20-30): each row the first day of a chargeable period it applies
     to, for corporation tax and for income tax, and the rate. A period that
     straddles a change takes the day-count hybrid (CA23222), rounded UP to two
     decimals of a per cent as HMRC requires; a period wholly inside one row takes
     that row's rate. Before the special rate pool existed (April 2008) it has no
     rate, and the answer is null, never a default. */
  var WDA_TABLE = {
    main:    [[null,         null,         0.25],
              ["2008-04-01", "2008-04-06", 0.20],    /* FA 2008 */
              ["2012-04-01", "2012-04-06", 0.18],    /* FA 2011 */
              ["2026-04-01", "2026-04-06", 0.14]],   /* FA 2026 */
    special: [["2008-04-01", "2008-04-06", 0.10],    /* FA 2008 */
              ["2012-04-01", "2012-04-06", 0.08],    /* FA 2011 */
              ["2019-04-01", "2019-04-06", 0.06]]    /* FA 2018 */
  };

  /* The structures and buildings allowance, Rulebook I section 4: 2% from 29
     October 2018, 3% for chargeable periods from 1 April 2020 (CT) or 6 April 2020
     (IT); a straddling period apportioned by days. Not rounded: the allowance is
     the cost times the days' share, worked in pence by whoever calls it. */
  var SBA = { from:"2018-10-29", years:100/3,
              table:[["2018-10-29", "2018-10-29", 0.02], ["2020-04-01", "2020-04-06", 0.03]] };

  /* s.56A, CA23225: a main or special rate pool of GBP 1,000 or less (before the
     allowance, for a 12-month period; proportionately for a longer or shorter one)
     may be written off in full instead of the normal allowance. */
  var SMALL_POOL_LIMIT = 1000;

  /* The super-deduction, Rulebook I section 3.3: companies only, new and unused
     plant, expenditure incurred from 1 April 2021 to 31 March 2023 (130% main
     rate, 50% special rate), and NOT on a contract signed before 3 March 2021. */
  var SUPER_DEDUCTION = { from:"2021-04-01", to:"2023-03-31", main:1.30, special:0.50, contract_from:"2021-03-03" };

  function dayOf(iso){ var d = new Date(iso + "T00:00:00Z"); return isNaN(d.getTime()) ? null : d; }

  /* The weighted rate across a period, from a dated table. round: true rounds a
     straddle up to two decimals of a per cent (CA23222). */
  function datedRate(table, periodStart, periodEnd, isCompany, round){
    var s = dayOf(String(periodStart).slice(0, 10)), e = dayOf(String(periodEnd).slice(0, 10));
    if(!s || !e) return null;
    var DAY = 86400000;
    var total = Math.round((e - s) / DAY) + 1;
    if(total <= 0) return null;
    var acc = 0, covered = 0, rates = [];
    for(var i = 0; i < table.length; i++){
      var fromIso = table[i][isCompany ? 0 : 1];
      var toIso = i + 1 < table.length ? table[i + 1][isCompany ? 0 : 1] : null;
      var from = fromIso === null ? s : dayOf(fromIso);
      var to = toIso === null ? null : dayOf(toIso);          /* exclusive */
      var a = from > s ? from : s;
      var b = (to !== null && to <= e) ? new Date(to.getTime() - DAY) : e;
      if(b < a) continue;
      var days = Math.round((b - a) / DAY) + 1;
      acc += days * table[i][2]; covered += days; rates.push(table[i][2]);
    }
    if(covered !== total) return null;                       /* part of the period has no rate */
    if(rates.length === 1) return rates[0];
    var r = acc / total;
    return round ? Math.ceil(r * 10000 - 1e-9) / 10000 : r;
  }

  /* CA23222 day-count hybrid, rounded UP to two decimals as HMRC requires.
     HMRC's worked example: 1 Jan 2026 to 31 Dec 2026 gives 14.99%. Since Phase
     159e it reads the dated table, so a period before April 2012 gets its own rate. */
  function hybridMainRate(periodStart, periodEnd, isCompany){
    return datedRate(WDA_TABLE.main, periodStart, periodEnd, isCompany, true);
  }
  function specialRate(periodStart, periodEnd, isCompany){
    return datedRate(WDA_TABLE.special, periodStart, periodEnd, isCompany, true);
  }
  function sbaRate(periodStart, periodEnd, isCompany){
    return datedRate(SBA.table, periodStart, periodEnd, isCompany, false);
  }

  function rangeFor(key){ return MARGINAL_RATE[key] || MARGINAL_RATE.uninc_ruk; }

  /* The client-facing sentence, so five engines cannot describe the same
     rates five different ways. */
  function describeShipped(key, flag){
    if(key === "company")
      return "company rates of 19% on small profits and 25% on large, with an effective 26.5% in the marginal band between \u00a350,000 and \u00a3250,000 \u2014 the actual figure depends on your profits and your associated company count";
    if(key === "uninc_scot"){
      flag && flag("Scottish claim \u2014 confirm the client\u2019s band. Scotland has six bands and the rate in force changed in 2023-24 and 2024-25, so an amended earlier year is valued at that year\u2019s rate, not today\u2019s");
      return "Scottish income tax range 19\u201348% assumed. Between \u00a3100,000 and \u00a3125,140 the withdrawal of the personal allowance creates an effective rate of about 67.5% \u2014 the highest anywhere in the UK, and NOT included in the figure above. If you are in that band, the saving is materially higher than shown";
    }
    return "income-tax range 20\u201345% assumed. The personal-allowance taper creates an effective 60% band between \u00a3100,000 and \u00a3125,140 which is NOT included here \u2014 if you are in it, the saving is higher than shown";
  }

  /* ===== PHASE 132, 14 SEPTEMBER 2026 - AC-1 AND TP-1 =====================

     AC-1 (CB_CTA.ct_rate_from_associated_companies, I-Q3). CTA 2010 as
     verified 14 September 2026: s.18A small profits rate on augmented profits
     not over the lower limit; s.18B marginal relief F x (U - A) x N/A between
     the limits; s.18D limits of GBP 50,000 and GBP 250,000, divided by one plus
     the number of associated companies and proportionately reduced for a
     period of under 12 months (s.18D(4)); s.18L augmented profits. The rates
     and the 3/200 fraction are each year's Finance Act's, as Rulebook I finding
     I-11 records them from 1 April 2023. THE ASSUMPTION IT STATES: augmented
     profits equal taxable profits - no exempt distributions - so A = N. */
  var CT_MARGINAL = { small:0.19, main:0.25, fraction:3/200, lower:50000, upper:250000, from:"2023-04-01" };

  function isIsoDay(v){
    if(typeof v !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v)) return false;
    var d = new Date(v + "T00:00:00Z");
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }

  /* Corporation tax on P under the marginal relief rules, with limits L and U. */
  function ctOn(P, L, U){
    if(P <= L) return CT_MARGINAL.small * P;
    if(P <= U) return CT_MARGINAL.main * P - CT_MARGINAL.fraction * (U - P);
    return CT_MARGINAL.main * P;
  }

  /* What an allowance of X is worth per pound: the tax it takes off. With no
     allowance given, the marginal rate at P itself. */
  function companyRate(P, X, L, U){
    if(typeof X === "number" && isFinite(X) && X > 0) return (ctOn(P, L, U) - ctOn(Math.max(0, P - X), L, U)) / X;
    return P <= L ? MARGINAL_RATE.company[0] : (P <= U ? MARGINAL_RATE.company[1] : CT_MARGINAL.main);
  }

  /* Everything AC-1 needs, and why it is not established when it is not. */
  function companyBasis(s){
    s = s || {};
    var n = (typeof s.associated_companies === "number" && isFinite(s.associated_companies) &&
             s.associated_companies >= 0 && Math.floor(s.associated_companies) === s.associated_companies) ? s.associated_companies : null;
    var P = (typeof s.taxable_profits === "number" && isFinite(s.taxable_profits) && s.taxable_profits >= 0) ? s.taxable_profits : null;
    var out = { established:false, count:n, profits:P, lower:null, upper:null, days:null, lengthKnown:false, why:[] };
    if(n === null) out.why.push("the associated company count has not been established");
    if(P === null) out.why.push("the company's taxable profits have not been established");
    var end = isIsoDay(s.accounting_period_end) ? s.accounting_period_end : null;
    var start = isIsoDay(s.accounting_period_start) ? s.accounting_period_start : null;
    var fraction = 1;
    if(end === null){
      out.why.push("the accounting year end is not known, so the rules in force for it cannot be chosen");
    } else {
      var twelve = CB_CASH.addMonths(end, -12);
      var yearStart = new Date(twelve.getTime() + 86400000).toISOString().slice(0, 10);
      if(start !== null && start <= end && start >= yearStart){
        out.lengthKnown = true;
        out.days = Math.round((new Date(end + "T00:00:00Z") - new Date(start + "T00:00:00Z")) / 86400000) + 1;
        if(start > yearStart) fraction = out.days / 365;
      }
      if((start !== null && start <= end ? start : yearStart) < CT_MARGINAL.from)
        out.why.push("the marginal relief limits this uses apply to accounting periods from 1 April 2023, and this one starts before that");
    }
    if(n !== null){
      out.lower = CT_MARGINAL.lower / (n + 1) * fraction;
      out.upper = CT_MARGINAL.upper / (n + 1) * fraction;
    }
    out.established = (out.why.length === 0);
    return out;
  }

  /* OFF: MARGINAL_RATE.company itself - the same array, so every figure is
     byte-identical. ON with the facts: the rate for the bottom allowance and
     the rate for the top one. ON without them: the shipped range (N4). */
  function companyRange(s, xLo, xHi){
    if(CB_CTA.ct_rate_from_associated_companies !== true) return MARGINAL_RATE.company;
    var b = companyBasis(s);
    if(!b.established) return MARGINAL_RATE.company;
    return [companyRate(b.profits, xLo, b.lower, b.upper), companyRate(b.profits, xHi, b.lower, b.upper)];
  }

  /* TP-1 (CB_CTA.income_tax_taper_band, I-Q2). ITA 2007 s.35(2), verified
     14 September 2026. THE TOP OF THE RANGE, CHECKED BEFORE IT WAS BUILT: the
     most an allowance can save a taxpayer whose adjusted net income is in the
     band is at the top of it, GBP 125,140, where the first GBP 25,140 of
     allowance takes income back through the whole band at the effective rate
     (40% x 1.5 = 60%) and the rest at the rate immediately below it (40%). A
     one-year computation would go on down to 20% and nil, but this engine's
     range values every pound of relief at a flat rate however many years it
     takes to arrive - its bottom is QE x 20% - and a top end banded to nil
     would fall below that bottom. So the rest stays at the rate below the band,
     as the brief set it. It is conservative in two ways that are stated:
     relief spread over several years could reach the band again, and a
     partnership gets one GBP 25,140 for the whole figure, not one per partner.
     Scotland: the effective rate is 1.5 x the Scottish rate at GBP 100,000 for
     that tax year (taperBandRate), and the rest is at that rate. */
  var TAPER_WIDTH = 25140;

  function taxYearOf(iso){
    if(!isIsoDay(iso)) return null;
    var y = parseInt(iso.slice(0, 4), 10), md = iso.slice(5);
    var first = (md <= "04-05") ? y - 1 : y;
    return first + "-" + String(first + 1).slice(2);
  }

  function bandRateAt(year, income){
    var y = SCOTLAND_BY_YEAR[year];
    if(!y) return null;
    for(var i = 0; i < y.bands.length; i++){
      var b = y.bands[i];
      if(income >= b[2] && (b[3] === null || income <= b[3])) return b[1];
    }
    return null;
  }

  function taperBasis(s, key, year){
    if(CB_CTA.income_tax_taper_band !== true || !s || s.taper_band !== true) return { established:false };
    if(key === "uninc_ruk") return { established:true, taperRate:0.60, belowRate:0.40, year:year };
    if(key === "uninc_scot" && year && SCOTLAND_BY_YEAR[year])
      return { established:true, taperRate:taperBandRate(year), belowRate:bandRateAt(year, 100000), year:year };
    return { established:false };
  }

  /* OFF, and ON without a known "in the band": QE_hi at the top of the shipped
     range, exactly as the five flows multiplied it. */
  function unincHigh(s, key, year, QE_hi){
    if(CB_CTA.income_tax_taper_band !== true) return QE_hi * rangeFor(key)[1];
    var t = taperBasis(s, key, year);
    if(!t.established) return QE_hi * rangeFor(key)[1];
    return t.taperRate * Math.min(QE_hi, TAPER_WIDTH) + t.belowRate * Math.max(0, QE_hi - TAPER_WIDTH);
  }

  function pounds(n){ return "£" + Math.round(n).toLocaleString("en-GB"); }
  function pct(r){ return (Math.round(r * 1000) / 10) + "%"; }

  /* The client-facing sentence follows both switches. Off, and on without the
     facts the switched figure needs, it is the shipped sentence - with, for
     AC-1 on, what is missing named after it. */
  function describe(key, flag, s){
    if(key === "company" && CB_CTA.ct_rate_from_associated_companies === true){
      var b = companyBasis(s);
      if(!b.established)
        return describeShipped(key, flag) + ". The associated company count is " + (b.count === null ? "not established" : String(b.count)) +
          " and the taxable profits are " + (b.profits === null ? "not established" : pounds(b.profits)) +
          ", so the full range is used: " + b.why.join("; ");
      var where = b.profits <= b.lower ? "at or below the lower limit, so relief is at 19%"
        : (b.profits <= b.upper ? "between the two limits, where marginal relief gives an effective 26.5%" : "above the upper limit, so relief is at 25%");
      return "corporation tax worked out from what you told us: taxable profits of " + pounds(b.profits) + " and " + b.count +
        " associated compan" + (b.count === 1 ? "y" : "ies") + ", so the marginal relief limits are " + pounds(b.lower) + " and " + pounds(b.upper) +
        " (CTA 2010 s.18D: £50,000 and £250,000 divided by the associated companies plus one" +
        (b.lengthKnown && b.days < 365 ? ", and reduced for an accounting period of " + b.days + " days" : "") + "). Your profits are " + where +
        "; an allowance that takes profits back across a limit is valued at the tax it actually takes off, band by band. This assumes your augmented profits equal your taxable profits, with no exempt distributions received (s.18L)" +
        (b.lengthKnown ? "" : ", and it takes the accounting period as twelve months - the length of the period is not known, and a shorter one would reduce both limits");
    }
    if(key !== "company" && CB_CTA.income_tax_taper_band === true){
      var year = taxYearOf(s && s.accounting_period_end);
      var t = taperBasis(s, key, year);
      if(t.established){
        if(key === "uninc_scot") flag && flag("Scottish claim — confirm the client’s band. Scotland has six bands and the rate in force changed in 2023-24 and 2024-25, so an amended earlier year is valued at that year’s rate, not today’s");
        var partnership = s && (s.claimant_type === "partnership" || s.claimant_type === "llp");
        return (key === "uninc_scot" ? "Scottish income tax" : "income tax") + " range: the bottom is " + pct(rangeFor(key)[0]) +
          ", and the top is worked out for adjusted net income between £100,000 and £125,140, as you told us — the first £25,140 of allowances at the effective " +
          pct(t.taperRate) + " the withdrawal of the personal allowance creates (ITA 2007 s.35), and the rest at " + pct(t.belowRate) +
          ", the rate immediately below that band" + (key === "uninc_scot" ? " for " + t.year : "") +
          (partnership ? ". For a partnership this uses one £25,140 band for the whole figure, which understates it where more than one partner is in the band" : "");
      }
    }
    return describeShipped(key, flag);
  }

  function basisNote(){ return "rates current at " + BASIS + ", per " + SOURCE; }

  /* RH-1 - item 12889350666, Rulebook I Addendum 1 section 6. Phase 129,
     12 September 2026. The unincorporated rate key, in ONE place instead of
     five copies of the same ternary in the sector engines.
     OFF (today): the property's nation stands in for the taxpayer's, exactly
     as every sector read it before - s.is_scotland. Byte-for-byte the same key.
     ON: a KNOWN main-home nation decides it. Unknown - never asked, "not
     sure", or partners in different nations - keeps the property proxy and
     says so; it is not a branch (N4), and neither nation is assumed. */
  function unincKey(s, flag){
    var proxy = (s && s.is_scotland) ? "uninc_scot" : "uninc_ruk";
    if(!CB_CTA.scottish_rate_from_main_home) return proxy;
    if(s && s.main_home_nation === "scotland") return "uninc_scot";
    if(s && s.main_home_nation === "rest_uk") return "uninc_ruk";
    if(flag) flag("RATE READ FROM THE PROPERTY'S NATION (RH-1) — whether the taxpayer pays Scottish income tax depends on their main home, which has not been established, so the property's nation has been used as a stand-in.");
    return proxy;
  }

  return { unincKey:unincKey,
           BASIS:BASIS, SOURCE:SOURCE, MARGINAL_RATE:MARGINAL_RATE,
           UNVERIFIED:UNVERIFIED, WDA:WDA, CHANGE_DATE:CHANGE_DATE,
           FIRST_YEAR:FIRST_YEAR, FYA_NEW_FROM:FYA_NEW_FROM, FE_FROM:FE_FROM,
           SCOTLAND_BY_YEAR:SCOTLAND_BY_YEAR, taperBandRate:taperBandRate,
           hybridMainRate:hybridMainRate, rangeFor:rangeFor,
           /* Phase 159e - the rates by date, the structures allowance, small pools */
           WDA_TABLE:WDA_TABLE, specialRate:specialRate, datedRate:datedRate, SBA:SBA, sbaRate:sbaRate,
           SMALL_POOL_LIMIT:SMALL_POOL_LIMIT, SUPER_DEDUCTION:SUPER_DEDUCTION,
           rangeForYear:rangeForYear, describe:describe, basisNote:basisNote,
           /* Phase 132 - AC-1 and TP-1 */
           CT_MARGINAL:CT_MARGINAL, companyBasis:companyBasis, companyRange:companyRange,
           unincHigh:unincHigh, taxYearOf:taxYearOf, TAPER_WIDTH:TAPER_WIDTH };
})();

/* ============================================================================
   CB_CASH — LEG-E11/BLD-T1 (two-number output) and BLD-T2 (four hard gates), board
   items 12804375487 / 12804375550. Everything upstream of this module already
   produces TS_lo/TS_hi, the "relief (certain)" figure: once entitlement and
   the statutory caps are settled, that relief reaches the client eventually,
   at worst as writing-down allowances stretched over many years. What this
   module adds is the SECOND, GATED number — how much of that relief converts
   to near-term CASH, and by which route:
     W1  amend: inside the amendment window (para 82 for a company, the
         self-assessment amendment window for an individual)          -> can be a repayment
     W2  current-period pooling: window closed, the asset still owned  -> no refund, lower future tax
     W3  closed: window closed and the property sold                   -> nil on this route
     W4  enquiry open: an HMRC enquiry extends the window; the engine
         never derives it                                              -> as W1
   These are Rulebook A's routes. HOW the cash arrives - amend, current year,
   WDA forward, loss carry-back - is the separate MECHANISM below, not a route
   (relabelled 12 September 2026 by the Phase 127 sweep; this header kept the
   old meanings until Phase 132b corrected it on 15 September 2026).
   Only W1 and W4 can produce an actual HMRC repayment; W2 reduces what is
   owed going forward and W3 gives nothing on this route — board item
   12829992666 turns on exactly this distinction, so the "refund" word is
   never used for W2/W3.
   ========================================================================= */
/* ---------------------------------------------------------------------------
   CB_TAXPOS — the two facts this engine has always READ and never ASKED FOR.

   Board item 12975908779.   Phase 96, 7 September 2026.

   THE DEFECT, IN ONE PARAGRAPH
     CB_CASH gate 1 reads s.sufficient_profit. CB_CASH gate 2 reads
     s.aia_headroom, and CB_BENEFIT.reliefsEstablished reads it again to
     decide whether any Annual Investment Allowance can be modelled at all.
     Until today no question in any of the five sector flows set either one,
     so both arrived undefined on every real client. That is not neutral: an
     undefined AIA headroom means NO first-year allowance is modelled, which
     is the SLOW end of the range, while an undefined profit position means
     relief is modelled as taken in full every year, which is the OPTIMISTIC
     end. Every figure we produced was pessimistic on one axis and optimistic
     on the other at the same time. This module captures both.

   THE £1m CAP, WHICH IS WHY THE FIRST QUESTION IS SHAPED THE WAY IT IS
     The Annual Investment Allowance is £1,000,000 (CAA 2001 s.51A, the
     figure lives once in CB_RATES.FIRST_YEAR.aia_limit). Three properties of
     it drive the question design:
       - it is ANNUAL, so it resets and last year's answer is worthless;
       - it is SHARED across companies under common control, so a client can
         be certain about their own company and still be wrong about the
         group;
       - spend can, and routinely does, EXCEED what is left of it.
     So we never derive headroom from anything. We ask, and we accept "I
     don't know" as a real answer.

   NO DEFAULT IS INVENTED FOR EITHER FACT, AND THAT IS THE POINT
     An unknown AIA headroom is written as "unsure", never as 0 and never as
     £1m. "unsure" is the value CB_CASH gate 2 already turns into
     gate.aiaHeadroom = null plus a stated reason - an OPEN question on the
     client's report, not a favourable answer. Non-negotiable N4, and it is
     the branch a refactor breaks silently, so it is asserted in the harness
     three ways: "none", "unsure", and absent.
   --------------------------------------------------------------------------- */
var CB_TAXPOS = (function(){

  function money(n){ return "\u00a3" + Math.round(n).toLocaleString("en-GB"); }

  /* cfg: { prefix, group, flag }  — spread into all five sector flows the
     same way CB_S187A.questions and CB_CTAQ.questions already are, so the
     wording cannot drift between sectors. */
  function questions(cfg){
    var p = cfg.prefix, g = cfg.group;
    var flag = cfg.flag || function(){};
    var LIMIT = CB_RATES.FIRST_YEAR.aia_limit;

    return [

    /* ---- AIA headroom — CB_CASH gate 2, CB_BENEFIT.reliefsEstablished --- */
    {id:p+"aia", group:g, type:"single",
     ask:"How much of the business’s £1 million annual investment allowance is still available for that year?",
     help:"This is the allowance that lets a business write off qualifying spending in full in the year it is incurred, instead of over many years. Your accountant works out what is left of it every year — it is on the capital allowances page of the tax computation. Three things catch people out: it resets each accounting year, so last year’s answer is no help; it is £1 million for the whole year, not per purchase; and it is SHARED between companies under common control, so another company in the group may already have used it. If you are not sure, say so — we will leave the timing open rather than assume.",
     opts:[["none","None — it has all been used"],
           ["known","Some is left, and I know roughly how much"],
           ["unsure","I don’t know"]],
     onSet:function(s,v){
       s.aia_answer = v;
       /* "none" is the only answer that closes the gate. Everything else —
          including "some is left" before the amount arrives — is "unsure",
          which CB_CASH turns into gate = null and a reason. NEVER 0, and
          NEVER the £1m limit. */
       s.aia_headroom = (v === "none") ? "none" : "unsure";
       if(v === "unsure")
         flag(s,"ANNUAL INVESTMENT ALLOWANCE HEADROOM NOT KNOWN — how fast this relief turns into cash cannot be sized until the accountant confirms what is left of the £1m allowance for that year, including any used by other companies under common control. The entitlement is unaffected; only the timing is open.");
     }},

    {id:p+"aiav", group:g, type:"currency",
     ask:"Roughly how much of it is still available?",
     help:"A round figure is fine — your accountant’s capital allowances computation for that year will show it. It cannot be more than £1 million, because that is the whole allowance for the year.",
     showIf:function(s){ return s.aia_answer === "known"; },
     onSet:function(s,v){
       var n = (typeof v === "number" && isFinite(v)) ? v : 0;
       if(n <= 0){ s.aia_headroom = "none"; return; }
       if(n > LIMIT)
         /* Kept as stated rather than quietly capped, so the mismatch is
            visible on the report and can be reconciled with the accountant.
            CB_BENEFIT applies the statutory ceiling itself with a Math.min
            against CB_RATES.FIRST_YEAR.aia_limit, so nothing downstream ever
            relieves more than £1m whatever is captured here. */
         flag(s,"STATED ANNUAL INVESTMENT ALLOWANCE HEADROOM OF " + money(n) + " EXCEEDS THE " + money(LIMIT) + " ANNUAL LIMIT — the allowance for a whole year cannot be larger than the allowance, so this figure needs reconciling with the accountant. The estimate uses no more than the statutory limit.");
       s.aia_headroom = n;
     }},

    /* ---- enough profit to absorb it — CB_CASH gate 1 ------------------- */
    {id:p+"prof", group:g, type:"single",
     ask:"In that year, did the business have enough taxable profit to absorb a deduction of this size?",
     help:"Capital allowances work by reducing taxable profit, so cash only comes back where there is profit to reduce. Your accountant will know from the tax computation or the management accounts for that year. If there was not enough, the relief is NOT lost — it increases a loss, which can be carried back against an earlier year or carried forward against later ones — it simply arrives later and in a different form. If you are not sure, say so; we will show the figure with the timing left open rather than assume the best case.",
     opts:[["yes","Yes — comfortably profitable that year"],
           ["no","No — around break-even, or loss-making"],
           ["unsure","I don’t know"]],
     onSet:function(s,v){
       s.sufficient_profit = v;
       if(v === "unsure")
         flag(s,"TAXABLE PROFIT POSITION NOT CONFIRMED — whether this relief produces cash now or increases a loss to be used later cannot be settled until the accountant confirms the profit for that year. The entitlement is unaffected; only the timing is open.");
     }}

    ];
  }

  return { questions:questions };
})();


var CB_CASH = (function(){
  /* THE CLAIM ROUTE IS RULEBOOK A's, AND HOW THE CASH ARRIVES IS A SEPARATE
     FACT. Corrected 12 September 2026 by the Phase 127 sweep. Until then ROUTE
     used W2, W3 and W4 for a return not yet filed, allowances carried forward
     and a loss carried back - three things other than the routes Rulebook A
     s.4 defines, which both Tax Implication Summary variants and the report
     chain key on. Rulebook A: W1 amend (inside the window); W2 current-period
     pooling (window closed, property still owned); W3 closed (window closed,
     property sold - nil, and the file gets the reasoned negative report); W4
     enquiry open (window extended - as W1). So an engine that called a
     still-owned client "W3" was routing a live claim to a dead one.
     MECHANISM keeps the four distinctions the sector engines' wording needs,
     under the key names they already used, and carries no W-code. W4 is never
     derived: no question captures an open enquiry, and an unknown fact never
     opens a window (N4). */
  var ROUTE = { AMEND:"W1", POOLING:"W2", CLOSED:"W3", ENQUIRY_OPEN:"W4" };
  var MECHANISM = { AMEND:"amend", CURRENT_YEAR:"current_year", WDA_FORWARD:"wda_forward", LOSS_CARRYBACK:"loss_carryback" };
  var DAY = 86400000;

  /* item 12829962267 — derive the amendment window from data already on file
     rather than asking the client to judge it. Company: para 15 Sch 18 FA
     1998, 12 months to amend running from the normal 12-month filing date =
     ~24 months after the accounting period end. Unincorporated: amend within
     12 months of the 31 January SA filing deadline that follows the tax year
     the period end falls in. Both are the ordinary-case rule of thumb, not a
     substitute for checking the actual filing date with the accountant —
     the engine says so in the assumption it raises alongside the figure. */
  /* PHASE 132, 14 September 2026 - A MONTH WITH NO SUCH DAY ENDS ON ITS LAST
     DAY. setUTCMonth rolls the overflow into the next month, so a 29 February
     2024 period end plus 24 months came out as 1 March 2026 and a company's
     window stayed open a day after it had closed. Clamped to the last day of
     the month it lands in: 28 February 2026. LIVE - it can only close a
     window, and by one day. saDeadline adds its twelve months to a 31 January,
     which no month can overflow, and goes through the same function so the two
     cannot drift. Takes an ISO date or a Date; returns a Date, or null. */
  function addMonths(dateOrISO, months){
    var d = (dateOrISO instanceof Date) ? dateOrISO : new Date(dateOrISO + "T00:00:00Z");
    if(isNaN(d.getTime())) return null;
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + months, day = d.getUTCDate();
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(day, last)));
  }
  function ctDeadline(periodEndISO){
    var d = new Date(periodEndISO + "T00:00:00Z");
    if(isNaN(d.getTime())) return null;
    return addMonths(d, 24);
  }
  function taxYearEndYearOf(d){
    var beforeApril5 = (d.getUTCMonth() < 3) || (d.getUTCMonth() === 3 && d.getUTCDate() <= 5);
    return beforeApril5 ? d.getUTCFullYear() : d.getUTCFullYear() + 1;
  }
  function saDeadline(periodEndISO){
    var d = new Date(periodEndISO + "T00:00:00Z");
    if(isNaN(d.getTime())) return null;
    var taxYearEndYear = taxYearEndYearOf(d);
    /* PHASE 159d (C25) — BASIS PERIOD REFORM. From the 2024-25 tax year a sole trader's or a partnership's profits, and
       so its capital allowances, are taxed by tax year: a period of account that does not end between 31 March and 5
       April is shared between the two tax years it straddles. The spend in it reaches the EARLIER year's return too,
       and that return closes a year sooner. OUR READING, put to the tax adviser: the window is the earlier return's
       (a 12-month period ending 30 June 2025 reaches the 2024-25 return: amendable until 31 January 2027, not 2028).
       Live: it can only close a window, by a year. */
    var aligned = (d.getUTCMonth() === 2 && d.getUTCDate() === 31) || (d.getUTCMonth() === 3 && d.getUTCDate() <= 5);
    if(!aligned && periodEndISO >= "2024-04-06"){
      var start = addMonths(d, -12);
      start = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      var startYear = taxYearEndYearOf(start);
      if(startYear < taxYearEndYear) taxYearEndYear = startYear;
    }
    // filing deadline is 31 Jan after the tax year end; amend within 12
    // further months of THAT date, not of the tax year end itself
    var filingDeadline = new Date(Date.UTC(taxYearEndYear + 1, 0, 31));
    return addMonths(filingDeadline, 12);   // Phase 132: the same month arithmetic as ctDeadline
  }
  /* PHASE 159d (item 7, C2 in the site engine) — THE LAST DAY IS A WHOLE UK DAY. The window compared a moment with the
     deadline's midnight, so the site's own reading closed at 00:00:01 on the last day. It compares UK dates now. */
  function inTimeOn(now, deadline){
    var day;
    try { day = new Intl.DateTimeFormat("en-CA", { timeZone:"Europe/London", year:"numeric", month:"2-digit", day:"2-digit" }).format(now); }
    catch(e){ day = now.toISOString().slice(0, 10); }
    return day <= deadline.toISOString().slice(0, 10);
  }
  /* PHASE 129b, 13 September 2026 (item 13034238993) - THE WINDOW IS THE ONE
     FOR THE YEAR THE MONEY WAS SPENT IN. Rulebook A v2, section 4: the annual
     investment allowance and first-year allowances are each "made for the
     chargeable period in which the expenditure is incurred" (CAA 2001
     ss.51A(2), 52(2) and 58(4A)), and W1 is "the full menu for the period of
     expenditure". So the return an amendment has to reach is the return for
     that period, not the latest one. Until today the deadline was worked out
     from the year end the client gave, however long before it the money was
     spent, so a purchase completed years earlier could be called in time for
     a refund when the return it belongs in had closed.
     THE PERIOD OF SPEND is the first year end on or after the completion date
     (Q9d), on the day and month of the year end given (Q1c). That assumes
     twelve-month accounting years that kept the same year end, and the
     sentence the client reads says so.
     WHERE THAT YEAR ENDS BEFORE THE YEAR END GIVEN it is used, live: the
     deadline can only move earlier, so a window can only close, never open.
     WHERE IT ENDS AFTER IT, the year end given still decides unless
     CB_CTA.window_from_later_spend_period is on - the one case where the
     correction would open a window the old reading closed, so it ships off.
     No completion date, or one that is not a date: the year end given, as
     before. The site funnel cannot reach that case (a date question will not
     move on without a value), and the back end passes the recorded period
     that holds the acquisition date, so for it the two readings agree. */
  function spendPeriodEnd(periodEndISO, spendISO){
    var pe = new Date(periodEndISO + "T00:00:00Z"), sp = new Date(spendISO + "T00:00:00Z");
    if(isNaN(pe.getTime()) || isNaN(sp.getTime())) return null;
    var m = pe.getUTCMonth(), d = pe.getUTCDate();
    function yearEnd(y){
      var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      return new Date(Date.UTC(y, m, Math.min(d, last)));
    }
    var end = yearEnd(sp.getUTCFullYear());
    if(end.getTime() < sp.getTime()) end = yearEnd(sp.getUTCFullYear() + 1);
    return end.toISOString().slice(0, 10);
  }
  function deriveAmendmentWindow(s, today){
    var periodEnd = s.accounting_period_end;
    /* PHASE 159b (E13): a period end is a whole ISO date. "2025" or "31/03/2025" is not one: not known (N4). */
    if(!periodEnd || typeof periodEnd !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd)) return { known:false };
    var basis = "year_end_given";
    var spendEnd = (typeof s.event_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.event_date)) ? spendPeriodEnd(periodEnd, s.event_date) : null;
    if(spendEnd && (spendEnd < periodEnd || (spendEnd > periodEnd && CB_CTA.window_from_later_spend_period === true))){
      periodEnd = spendEnd; basis = "period_of_spend";
    }
    var now = today || new Date();
    if(s.claimant_type !== "partnership" && s.claimant_type !== "llp"){
      var deadline = (s.claimant_type === "company") ? ctDeadline(periodEnd) : saDeadline(periodEnd);
      if(!deadline) return { known:false };
      return { known:true, deadline:deadline, inTime: inTimeOn(now, deadline), periodEnd:periodEnd, basis:basis };
    }
    /* PHASE 132, 14 September 2026 - A PARTNERSHIP WITH A COMPANY PARTNER FILES
       ON THE COMPANY DATE. TMA 1970 s.12ABA(4)(b): for "a partnership which
       includes one or more companies" the filing date is the end of the period
       in s.12AA(5B) or (5C); s.12AA(5B) is the first anniversary of the end of
       the period, and s.12ABA(2) allows twelve months after the filing date to
       amend - so period end plus 24 months, which is ctDeadline. (5C), where
       the notice to file came more than nine months after the period end, can
       only make it LATER, so it is never applied here and the sentence says so.
       Until today every partnership and LLP was on the individual date.
       Against the individual date the company date is EARLIER for period ends
       6 April to 30 January (31 December 2024: 31 December 2026, not 31 January
       2027), THE SAME on 31 January, and LATER for 1 February to 5 April
       (31 March 2024: 31 March 2026, not 31 January 2026).
         KNOWN company partner: the company date where it is earlier - LIVE,
           close-only. Where it is later, only with
           CB_CTA.window_company_member_date on (AW-2, PT-Q1); off, the
           individual date, as before.
         KNOWN no company partner: the individual date, exactly as before.
         NOT KNOWN - "not sure" and no answer, which every flow stores alike: a
           window is open only if it is open on BOTH dates and closed only if
           it is closed on both. Between the two it is not known, and is
           marked ambiguous so that a fallback "in time" answer cannot open a
           route either (N4). Also LIVE, and also close-only. */
    var sa = saDeadline(periodEnd), co = ctDeadline(periodEnd);
    if(!sa || !co) return { known:false };
    var deadlines = { individual:sa, company:co };
    if(s.partnership_has_company_member === false)
      return { known:true, deadline:sa, inTime: inTimeOn(now, sa), periodEnd:periodEnd, basis:basis };
    if(s.partnership_has_company_member === true){
      var companyDate = (co.getTime() <= sa.getTime()) || CB_CTA.window_company_member_date === true;
      var used = companyDate ? co : sa;
      return { known:true, deadline:used, inTime: inTimeOn(now, used), periodEnd:periodEnd, basis:basis,
               member:"company", memberDate: companyDate ? "company" : "individual_company_later", deadlines:deadlines };
    }
    var early = (co.getTime() <= sa.getTime()) ? co : sa, late = (early === co) ? sa : co;
    if(inTimeOn(now, early))
      return { known:true, deadline:early, inTime:true, periodEnd:periodEnd, basis:basis, member:"not_known", deadlines:deadlines };
    if(!inTimeOn(now, late))
      return { known:true, deadline:late, inTime:false, periodEnd:periodEnd, basis:basis, member:"not_known", deadlines:deadlines };
    return { known:false, ambiguous:true, periodEnd:periodEnd, basis:basis, member:"not_known", deadlines:deadlines };
  }
  /* The sentence all five flows print about a known window, written once so it
     cannot drift between sectors. On the year end given it is word for word
     the sentence each flow printed before Phase 129b. */
  function describeWindow(s, win){
    if(win && win.ambiguous === true && win.deadlines)
      return "whether the partnership return for the accounting year ending " + win.periodEnd + " is still open to amend is not known: it turns on whether any partner or LLP member is a company, which has not been established. With every partner an individual it could be amended until " +
        win.deadlines.individual.toISOString().slice(0, 10) + "; with a company partner or member the return is due on the first anniversary of the period end (TMA 1970 s.12AA(5B) and s.12ABA(4)(b)) and could be amended until " +
        win.deadlines.company.toISOString().slice(0, 10) + ". Today falls between the two, so it is not treated as open (confirm who the partners are, and the exact statutory filing date, with your accountant)";
    if(!win || !win.known) return null;
    var text = describeKnownWindow(s, win);
    if(win.member === "company" && win.memberDate === "company")
      return text + "; a partner or LLP member is a company, so the partnership return is due on the first anniversary of the period end (TMA 1970 s.12AA(5B) and s.12ABA(4)(b)) and can be amended for twelve months after that, until " + win.deadline.toISOString().slice(0, 10) + " - a later filing date under s.12AA(5C), which applies only where the notice to file came more than nine months after the period end, is not assumed";
    if(win.member === "company")
      return text + "; a partner or LLP member is a company, which would put the return on the company date (TMA 1970 s.12AA(5B)) and keep it open until " + win.deadlines.company.toISOString().slice(0, 10) + ", but whether one company partner moves the whole partnership onto that date is not yet settled, so the earlier date for individual partners, " + win.deadlines.individual.toISOString().slice(0, 10) + ", is used";
    if(win.member === "not_known")
      return text + "; whether any partner or LLP member is a company is not known - a company partner puts the return on the company date (TMA 1970 s.12AA(5B)) instead of the individual one - and the return is " + (win.inTime ? "still open" : "no longer open") + " on either date";
    return text;
  }
  function describeKnownWindow(s, win){
    var state = win.inTime ? "still open to amend" : "no longer open to amend";
    if(win.basis === "period_of_spend")
      return "amendment window worked out for the accounting year the money was spent in, ending " + win.periodEnd + " (from the year end given, " + s.accounting_period_end + ", and the completion date, " + s.event_date + "): the return for that year is " + state + " (ordinary-case rule of thumb, which assumes twelve-month accounting years that have kept the same year end - confirm the exact statutory filing date with your accountant)";
    return "amendment window derived from the accounting year end given (" + s.accounting_period_end + "): the return is " + state + " (ordinary-case rule of thumb, confirm the exact statutory filing date with your accountant)";
  }
  /* PHASE 129b (item 13034277722) - what the five flows say about speed when
     the window is NOT KNOWN: no dates to work it out from, and the fallback
     question unanswered or answered "not sure". Until then they said "with the
     return out of time", which asserts a fact nobody had established. */
  var SPEED_WINDOW_UNKNOWN = "The relief isn\u2019t lost. Whether the return for the year the money was spent in is still open to amendment isn\u2019t confirmed yet, so this is shown the slower way, as writing-down allowances over future years, until it is.";

  /* BLD-T2 — the four hard gates on the CASH figure. None of them touch the
     "certain" relief (TS) computed upstream; each can only zero or narrow
     the gated cash-benefit range and must say why. */
  function computeCashBenefit(s, TS_lo, TS_hi, flagFn){
    var gate = { profits:true, aiaHeadroom:true, poolBalances:true, priorClaims:true };
    var reasons = [];

    // Gate 1 — profits: is there enough taxable profit to actually absorb the
    // allowance as cash now, rather than it just enlarging a loss?
    if(s.sufficient_profit === "no"){
      gate.profits = false;
      reasons.push("insufficient taxable profit confirmed for the target period — the allowance still stands, but on its own it cannot produce cash now (see the loss carry-back route)");
    } else if(s.sufficient_profit === "unsure" || s.sufficient_profit === undefined){
      gate.profits = null;
      reasons.push("profit position for the target period not yet confirmed");
    }

    // Gate 2 — AIA headroom: the £1m cap is annual and shared across a
    // group (D1a); spend can exceed what's left of it.
    if(s.aia_headroom === "none"){
      gate.aiaHeadroom = false;
      reasons.push("no Annual Investment Allowance headroom left this period (used elsewhere, or across the group) — the excess falls to slower writing-down allowances");
    } else if(s.aia_headroom === "unsure" || s.aia_headroom === undefined){
      gate.aiaHeadroom = null;
      reasons.push("AIA headroom for this period not yet confirmed");
    }

    // Gate 3 — pool balances: CB_POOL already carries whether the main/
    // special-rate split is measured or unknown; an unknown split means the
    // cash figure cannot be sized because we don't know which WDA rate (or
    // which first-year relief) the money is even relieved at.
    if(s.pool_split_basis === "unknown" || s.pool_split_basis === undefined){
      gate.poolBalances = null;
      reasons.push("main/special-rate pool split not yet determined — needed to size how fast this pool of money relieves");
    }

    // Gate 4 — prior claims: fixtures already claimed stop the whole estimate
    // upstream (Q20/prior_claim_self); this gate additionally catches AIA
    // already used against OTHER expenditure this period, which is a
    // different fact from a prior claim on the SAME fixtures.
    if(s.prior_claim_self){
      gate.priorClaims = false;
      reasons.push("fixtures already claimed — no further allowance to convert to cash");
    } else if(s.aia_used_elsewhere === "yes"){
      gate.priorClaims = false;
      /* THE REASON SAYS WHAT THE FLAG SUPPORTS, AND NOT MORE. Corrected
         8 September 2026. It used to read "no headroom left for this spend",
         which the flag cannot support: aia_used_elsewhere is a BOOLEAN and a
         client who has spent some of the allowance elsewhere may have plenty
         left. The harness asserts exactly that case - headroom 250,000 with
         the flag set - so the old wording was printed to a client in the one
         scenario the suite pins. The GATE still closes, because closing it
         understates the benefit and that is the safe direction; only the
         explanation changed, and no figure moved. */
      reasons.push("AIA has been claimed against other expenditure this period and we cannot tell how much of the allowance is left for this spend, so none is modelled");
    }
    /* DECIDED 8 SEPTEMBER 2026: THE FOLD IS CONFIRMED AND THIS FACT GETS NO
       QUESTION OF ITS OWN. Board item 12991117818 asked for a second opinion
       on Phase 96's decision, and the second opinion is that a separate
       question would not help, for a reason the original note did not reach:
       AS A BOOLEAN THIS FACT CANNOT DECIDE ANYTHING ON ITS OWN. "Some of the
       allowance went elsewhere" does not tell us whether any is left, so a
       question capturing it would produce an answer that still could not size
       the relief. The fact that WOULD decide it is the numeric headroom, and
       that is already open as Q91. Capturing a boolean would add a client
       question, add a second near-identical reason to the report, and change
       no figure - the worst of the three outcomes available.
       WHAT WAS FIXED INSTEAD is the reason text above, which over-claimed.
       s.aia_used_elsewhere IS STILL CAPTURED BY NO QUESTION, AND THAT IS
       DELIBERATE AS OF 7 SEPTEMBER 2026 (Phase 96, item 12975908779).
       The new allowance question in CB_TAXPOS could set it — "it has all been
       used" is the same fact — but it already sets aia_headroom to "none",
       which closes gate 2 above. Setting both would close two gates on one
       fact and print the client two near-identical reasons for it. So the
       question feeds gate 2 only, and this branch stays reachable for a
       caller that knows the narrower fact: AIA spent on OTHER expenditure,
       which is not the same as no headroom for any reason. It is uncaptured
       on purpose, not forgotten. */

    var blocked = (gate.profits === false) || (gate.aiaHeadroom === false) ||
                  (gate.poolBalances === false) || (gate.priorClaims === false);
    var unresolved = !blocked && ((gate.profits === null) || (gate.aiaHeadroom === null) ||
                  (gate.poolBalances === null) || (gate.priorClaims === null));

    // Route classification. ROUTE is Rulebook A's (board item 12829992666 reads
    // `route` off this result to decide whether "refund" language is used at
    // all); MECHANISM is how the cash arrives, and it is what the sector
    // engines' wording and the cash figure below key on. Corrected 12 September
    // 2026: every branch, every reason and every cash figure is what it was
    // before; only the codes changed, and W3 is now named where it applies.
    var win = deriveAmendmentWindow(s);
    var route = null, mechanism = null, refundEligible = false;
    if(s.still_own_property === "no"){
      // item 12829962158 — the route that depends on ongoing ownership (W2)
      // doesn't apply to an asset already disposed of; only amending a return
      // from while it was still owned (W1) remains open, and otherwise W3 -
      // but W3 only on a window actually known to be closed. Unknown stays null.
      if(win.known && win.inTime){ route = ROUTE.AMEND; mechanism = MECHANISM.AMEND; refundEligible = true; }
      /* PHASE 132: a window open on one partnership filing date and shut on the
         other is not open, and a fallback "in time" cannot say it is (N4). */
      else if(win.known === false && win.ambiguous !== true && s.return_in_time === true){ route = ROUTE.AMEND; mechanism = MECHANISM.AMEND; refundEligible = true; }
      else {
        route = ((win.known && !win.inTime) || (win.known === false && s.return_in_time === false)) ? ROUTE.CLOSED : null;
        /* PHASE 129b: the words follow the route. W3 is a window KNOWN to be
           closed; with no route the window is not known, and saying it "has
           closed" asserted a fact nobody had established. */
        reasons.push(route === ROUTE.CLOSED
          ? "property since disposed and the amendment window for the period you owned it has closed — no route left to accelerate this into cash; check the disposal itself for a balancing adjustment"
          : "property since disposed, and whether the amendment window for the period you owned it is still open is not yet confirmed — no cash figure is shown until it is; check the disposal itself for a balancing adjustment");
      }
    } else if(win.known ? win.inTime : (win.ambiguous !== true && s.return_in_time === true)){   // Phase 132: never on an ambiguous window
      route = ROUTE.AMEND; mechanism = MECHANISM.AMEND; refundEligible = true;
    } else if(s.return_filed === "no"){
      // A return not yet filed for the period is inside the W1 window, but
      // nothing has been paid for it, so there is nothing to repay. No
      // question captures return_filed: only a caller that supplies it lands here.
      route = ROUTE.AMEND; mechanism = MECHANISM.CURRENT_YEAR; refundEligible = false;
    } else if((win.known && !win.inTime) || s.return_in_time === false){
      // Rulebook A W2: window closed, property still owned, relief through
      // writing-down allowances on the pooled balance.
      /* W2 NEEDS THE PROPERTY KNOWN TO BE STILL OWNED. Corrected 12 September
         2026 by Phase 129. Until then every client whose ownership was not a
         known "no" reached this branch - "not sure" and a client never asked
         alike - so an unknown fact opened W2 and let a cash figure stand, which
         is N4 broken. Now only a known "yes" reaches W2. "unsure" and ABSENT
         behave identically: no route, no mechanism, no cash figure, and a
         reason naming the missing fact. The relief itself (TS) is untouched. */
      if(s.still_own_property === "yes"){
        route = ROUTE.POOLING; mechanism = MECHANISM.WDA_FORWARD; refundEligible = false;
      } else {
        route = null;
        reasons.push("whether the property is still owned is not yet confirmed — with the amendment window closed, the only route left to this relief needs the property still to be owned, so no cash figure is shown until that is confirmed");
      }
    } else {
      /* PHASE 129b (item 13034277722): the window is NOT KNOWN - no dates to
         work it out from, and the fallback question unanswered or answered
         "not sure", which every flow now stores as unanswered. No route and no
         cash figure, as before, and now a reason naming the fact, not silence. */
      route = null;
      reasons.push("whether the tax return for the year the money was spent in is still open to amendment is not yet confirmed — no cash figure is shown until it is");
    }
    // A LOSS CARRIED BACK IS A MECHANISM, NOT A ROUTE. It can produce a
    // repayment even where W1 isn't available in its own right (e.g. the claim
    // itself creates the loss), and the route stays what it was. On W2 that is
    // a repayment the house rule as written does not cover - an edge case open
    // with the tax adviser, beside the payments-on-account one.
    /* ONLY ON A ROUTE THAT IS ACTUALLY OPEN. Phase 129, 12 September 2026. A
       loss can only be created by an allowance that can be claimed, and a claim
       needs W1 or W2. Until then a carried-back loss set the mechanism on ANY
       route - so it revived a cash figure on W3 (Rulebook A: nil), on a sold
       property whose window was not known, and on an unknown ownership with the
       window closed. Every one of those moves a figure to nothing, never up. */
    if(s.claim_creates_loss === "yes" && s.loss_carried_back === "yes" &&
       (route === ROUTE.AMEND || route === ROUTE.POOLING)){
      mechanism = MECHANISM.LOSS_CARRYBACK; refundEligible = true;
    }

    var cash = (blocked || !mechanism) ? [null,null] : [TS_lo, TS_hi];

    return {
      gate:gate, blocked:blocked, unresolved:unresolved, reasons:reasons,
      route:route, mechanism:mechanism, refundEligible:refundEligible, window:win, cash:cash
    };
  }

  return { ROUTE:ROUTE, MECHANISM:MECHANISM, deriveAmendmentWindow:deriveAmendmentWindow,
           computeCashBenefit:computeCashBenefit, ctDeadline:ctDeadline, saDeadline:saDeadline, addMonths:addMonths,
           spendPeriodEnd:spendPeriodEnd, describeWindow:describeWindow, SPEED_WINDOW_UNKNOWN:SPEED_WINDOW_UNKNOWN };
})();


/* ---------------------------------------------------------------------------
   CB_S187A - CAA 2001 s.187A: which requirement applies, on which clock.
   Board items A-6 (12921347006), A-5 (12921347005), A-1 (12921346992),
   A-4 (12921347004). Rulebook: Statutory Rules Register A, Addendum 1
   (the two-year fixed-value window), rows A-F1 to A-F30.

   WHAT WAS WRONG, AND WHY IT WAS FOUR DEFECTS AND NOT ONE

   The engine had a single fixed-value question that asked the client whether
   two years had passed since THEY took on the property, and treated the answer
   as decisive. Three separate things are wrong with that, and a fourth was
   missing entirely:

     A-6  Nothing recorded which item of the s.196 Table the PAST OWNER's
          disposal fell under. That item is the fork in the statute: items
          1, 5 and 9 lead to the fixed value requirement, items 2 and 3 and
          s.61 item 7 lead to the disposal value statement requirement, and
          the two are different tests on different clocks. Without it the
          engine could not choose, so it always behaved as though the first
          fork had been taken. A-6 is built FIRST because A-1 and A-4 both
          read what it captures.

     A-5  No past_owner_cessation_date. Both FA 2012 Sch 10 para 13
          transitionals gate on when the PAST OWNER ceased to be treated as
          owning the plant - para 13(1) for whether the regime applies at
          all, para 13(2) for whether the pooling requirement does. The
          engine had only the client's own acquisition date, which is a
          different date whenever anyone sits between the two.

     A-1  s.187A(9) does not run the clock from the client's acquisition. It
          runs it from the acquisition by THE PURCHASER FROM THE PAST OWNER
          (items 1 and 9), or from the grant of the lease to the lessee
          (item 5). Where a developer, charity, housing association or
          non-claiming propco sits in between, the window opened and closed
          around a transaction our client was not party to - and may have
          expired before they were involved at all. The engine reported a
          live window on a claim that died years earlier. HMRC's own pages
          disagree with each other here: CA26480 states the statutory rule,
          CA26478 glosses it as running from the new owner's acquisition,
          and the shipped question paraphrased the gloss.

     A-4  There was no disposal value statement branch anywhere. s.187A(3)(c),
          (10) and (11) were unreachable, so the item 2 / item 3 / s.61 item 7
          cases returned a figure where the law returns nil.

   THE RULE THIS MODULE IS BUILT ON: UNKNOWN IS NOT A BRANCH

   Every gate below that would RELIEVE the client - switch the regime off,
   switch the pooling requirement off, treat a window as open, treat a
   statement as in time - fires only on a date that is actually known. An
   absent or unparseable date leaves the restriction in force and raises a
   capture flag. This is deliberate and it is the reason defect F-2 exists on
   this board: an unknown grant that defaulted to nil silently inflated
   claims. The same trap is available here in at least four places and is
   closed in all four.

   WHAT THIS MODULE DELIBERATELY DOES NOT DO

     A-2 (12921346993, gated on A-Q8) is the s.187A(6)(b) statements route -
     a third way of satisfying the fixed value requirement, with no time
     limit. It is NOT built here. That is why a closed window returns INDET
     with a named capture step and never a settled NIL: returning NIL would
     silently decide A-2 against the client.

     A-3 (12921346994, gated on B-Q4) is the test of whether the fixed value
     requirement applies at all where the past owner never claimed. The
     existing gating is left exactly as it was.

   Neither is coded, and no rule below depends on either being resolved.
   --------------------------------------------------------------------------- */
var CB_S187A = (function(){

  /* Which item of the s.196 Table (or s.61) the past owner's disposal fell
     under. Values are the rulebook's, not invented here. */
  var ITEM = {
    I1:      "196/1",    /* cessation of ownership on a sale of the interest    */
    I2:      "196/2",    /* the same, at less than market value                 */
    I3:      "196/3",    /* cessation where neither 1 nor 2 applies             */
    I5:      "196/5",    /* lessee became owner under s.183                     */
    I9:      "196/9",    /* permanent discontinuance, then sale of interest     */
    S61_7:   "61/7",     /* permanent discontinuance of the qualifying activity */
    UNKNOWN: "unknown"
  };

  /* Which requirement that item leads to. */
  var TRACK = {
    FVR:     "FVR",      /* fixed value requirement - s.187A(5)-(9)      */
    DVS:     "DVS",      /* disposal value statement - s.187A(10)-(11)   */
    UNKNOWN: "UNKNOWN"
  };

  var OUT = {
    OFF:    "OFF",       /* s.187A does not apply at all (A-F1)            */
    LIVE:   "LIVE",      /* window open, both routes still available       */
    CAP_DV: "CAP-DV",    /* satisfied; capped at the stated disposal value */
    NIL:    "NIL",       /* requirement applies and is not satisfied       */
    SATIS:  "SATISFIED",  /* a relevant apportionment was made (A-F12)     */
    INDET:  "INDET"      /* cannot be established; conservative floor nil  */
  };

  var TWO_YEARS_MS = 2 * 365.25 * 24 * 60 * 60 * 1000;   /* PHASE 159d: no longer read here - twoYearsFrom */
  /* PHASE 159d (C10, E14): "THE PERIOD OF 2 YEARS BEGINNING WITH" A DATE, IN CALENDAR TERMS. It ends on the day before
     the second anniversary (a 1 June 2025 purchase: 31 May 2027), whatever leap days fall inside it. It was 730.5 days
     after the date, which put the end at noon on the anniversary, or a day later across a 29 February. OUR READING, put to
     the tax adviser; it can only close a period, by a day. */
  function twoYearsFrom(d){
    if(!(d instanceof Date) || isNaN(d.getTime())) return null;
    return new Date(Date.UTC(d.getUTCFullYear() + 2, d.getUTCMonth(), d.getUTCDate()) - 24 * 60 * 60 * 1000);
  }
  /* PHASE 159d: a moment as its UK date, "YYYY-MM-DD", so the last day of a period is open all day. */
  function ukDayOf(d){
    try { return new Intl.DateTimeFormat("en-CA", { timeZone:"Europe/London", year:"numeric", month:"2-digit", day:"2-digit" }).format(d); }
    catch(e){ return d.toISOString().slice(0, 10); }
  }

  /* PHASE 159b (E13): an ISO date ("2014-04-01", or with a time) or a Date, and nothing else. "01/04/2014" was read
     the American way (4 January), and a bare year "2014" as 1 January 2014 — a relieving reading of a date that
     could be any day that year. Anything else is NOT KNOWN, and an unknown date relieves nothing (N4). */
  function parseDate(v){
    if(!v) return null;
    if(!(v instanceof Date) && !(typeof v === "string" && /^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:\d{2})?)?$/.test(v.trim()))) return null;
    var d = (v instanceof Date) ? v : new Date(v.trim().length === 10 ? v.trim() + "T00:00:00Z" : v.trim());
    return isNaN(d.getTime()) ? null : d;
  }

  function now(s){
    if(s && s.__now) return parseDate(s.__now) || new Date();
    return new Date();
  }

  /* -------------------------------------------------------------------------
     A-6 - which s.196 Table item, DERIVED and never asked.

     The client cannot be asked "which item of the s.196 Table did the past
     owner's disposal fall under". They can be asked what happened, which is
     what the question set below does; the classification is done here. This
     follows the precedent already set on this board by the amendment window,
     which is derived from the acquisition date and the accounting period
     rather than put to the client (item 12829962267), and by
     CB_ELECTION.section, which derives the item for the CLIENT's own
     transaction from exactly this kind of lay fact.

     NOTE ON A SOURCE CONFLICT - FIRST RESOLVED THE WRONG WAY, AND REVERSED ON
     13 SEPTEMBER 2026 BY PHASE 129a. Rulebook A Addendum 1 row T23 glosses
     item 9 as "permanent discontinuance followed by sale of the qualifying
     interest", and that is what the s.196 Table says (legislation.gov.uk,
     read 12 and 13 September 2026). Rulebook C row E1/E-A2 and
     CB_ELECTION.section had item 9 as an incoming lessee's premium with no
     s.183 election, taken from CA26800, which names no Table item. This note
     used to follow those two because they agreed with each other. Two of our
     own artefacts agreeing is not a source; the Table governs, T23 is right,
     and Rulebook C now carries the corrected rows.
     THE CODE DOES NOT MOVE ON ITS OWN. A lease premium with no s.183 election
     still returns I9 on the fixed value track while
     CB_CTA.lease_premium_not_item9 is off, because that is today's behaviour
     and which route those facts do take is the tax adviser's question. With
     the switch on it returns the UNKNOWN track with a capture step naming the
     adviser. The real item 9 - a discontinuance followed by a sale - has no
     case of its own: it is answered today as "sold_market", item 1, which is
     the same fixed value track on the same clock, so no outcome turns on it.
     ------------------------------------------------------------------------- */
  function disposalItem(s){
    s = s || {};

    switch(s.past_owner_disposal_mode){

      case "sold_market":
        return { item:ITEM.I1, track:TRACK.FVR,
                 why:"the earlier owner sold the property on ordinary open-market terms — s.196 Table item 1" };

      case "new_lease_premium":
        if(s.past_owner_s183_election === "yes")
          return { item:ITEM.I5, track:TRACK.FVR,
                   why:"the earlier owner granted a new lease for a premium and made a joint election with the incoming tenant — s.196 Table item 5" };
        if(s.past_owner_s183_election === "no" && CB_CTA.lease_premium_not_item9)
          return { item:ITEM.UNKNOWN, track:TRACK.UNKNOWN, switched:"lease_premium_not_item9",
                   why:"the earlier owner granted a new lease for a premium with no joint election. Which item of the s.196 Table that falls under is not established — item 9 is a permanent discontinuance followed by a sale, not a lease — so it is not yet known which of the two statutory requirements applies. This is a switched position (CB_CTA.lease_premium_not_item9) that stands only if a chartered tax adviser has answered it that way",
                   action:"route not established — put to the tax adviser: which item of the s.196 Table, if any, applies where a lease is granted for a premium with no joint election. Asking the client again will not settle it" };
        if(s.past_owner_s183_election === "no")
          return { item:ITEM.I9, track:TRACK.FVR,
                   why:"the earlier owner granted a new lease for a premium with no joint election — s.196 Table item 9" };
        return { item:ITEM.UNKNOWN, track:TRACK.UNKNOWN,
                 why:"the earlier owner granted a new lease for a premium, but whether a joint election was made with the incoming tenant is not known — that single fact decides which item of the s.196 Table applies" };

      case "sold_undervalue":
        return { item:ITEM.I2, track:TRACK.DVS,
                 why:"the earlier owner transferred the property for less than it was worth — s.196 Table item 2, which leads to the disposal value statement requirement and not to the fixed value requirement" };

      case "ceased_no_sale":
        return { item:ITEM.I3, track:TRACK.DVS,
                 why:"the earlier owner stopped owning the fixtures without a sale of the interest — s.196 Table item 3, which leads to the disposal value statement requirement" };

      case "discontinued_trade":
        return { item:ITEM.S61_7, track:TRACK.DVS,
                 why:"the earlier owner permanently stopped trading from the property and brought a disposal value into account without selling — s.61 Table item 7, which leads to the disposal value statement requirement" };

      default:
        return { item:ITEM.UNKNOWN, track:TRACK.UNKNOWN,
                 why:"how the earlier owner stopped owning the fixtures has not been established, so it is not yet known which of the two statutory requirements applies" };
    }
  }

  /* -------------------------------------------------------------------------
     A-5 - FA 2012 Sch 10 paras 11 and 13, both keyed on the PAST OWNER's
     cessation of ownership.

     para 11     the s.187A regime has effect for new expenditure incurred on
                 or after 1 April 2012 (CT) / 6 April 2012 (IT). The split
                 follows the CURRENT owner's charge, because it is the current
                 owner's new expenditure the paragraph speaks of.
     para 13(1)  a period of ownership that BEGAN AND ENDED before that date is
                 not a relevant earlier time. A period cannot end before it
                 begins, so a cessation earlier than the commencement date is
                 by itself sufficient - no separate start date is needed.
     para 13(2)  the pooling requirement does not apply where the past owner's
                 period of ownership ends no later than TWO YEARS after that
                 date.

     Both paragraphs RELIEVE, so both fire only on a known date.
     ------------------------------------------------------------------------- */
  function commencementDate(s){
    return ((s && s.claimant_type) === "company")
      ? new Date("2012-04-01T00:00:00Z")
      : new Date("2012-04-06T00:00:00Z");
  }

  /* para 13(1) - is the regime switched off for this past owner? */
  function regimeOff(s){
    s = s || {};
    var cess = parseDate(s.past_owner_cessation_date);
    if(!cess) return false;                       /* unknown -> regime stays on */
    return cess < commencementDate(s);
  }

  /* para 13(2) - is the pooling requirement in force? */
  function poolingRequirementInForce(s){
    s = s || {};
    var cess = parseDate(s.past_owner_cessation_date);
    if(!cess) return true;                        /* unknown -> stays in force */
    var limit = twoYearsFrom(commencementDate(s));
    return cess > limit;
  }

  /* -------------------------------------------------------------------------
     A-1 - who the purchaser from the past owner is, and therefore which
     acquisition date starts the relevant 2 year period.

     The engine already knows enough to derive this in the two clear cases:
     a seller who was themselves entitled IS the past owner, so the client
     bought directly from them; a seller who was NOT entitled, sitting in
     front of an earlier owner who WAS, is by definition an intervening owner.
     Everything else is unsure, and unsure does not resolve in the client's
     favour. An explicit answer, where one has been given, wins over the
     derivation.
     ------------------------------------------------------------------------- */
  function interveningOwner(s){
    s = s || {};
    if(s.intervening_owner === "yes" || s.intervening_owner === "no") return s.intervening_owner;
    if(s.prior_owner_entitled === "yes") return "no";
    if(s.prior_owner_entitled === "no" && s.earlier_entitled_owner === "yes") return "yes";
    return "unsure";
  }

  /* The start of the relevant 2 year period - s.187A(9). */
  function windowStart(s){
    s = s || {};
    var di = disposalItem(s);
    var iv = interveningOwner(s);

    /* Item 5: the clock runs from the grant of the lease to that lessee,
       whoever the client is. s.187A(9)(b). */
    if(di.item === ITEM.I5){
      var g = parseDate(s.past_owner_lease_grant_date) || (iv === "no" ? parseDate(s.grant_date) : null);
      if(g) return { date:g, derivable:true, basis:"lease_grant",
                     why:"the two-year period runs from the grant of that lease (s.187A(9)(b))" };
      return { date:null, derivable:false, basis:"lease_grant",
               why:"the two-year period runs from the grant of the lease to the incoming tenant, and that date is not known" };
    }

    if(di.item === ITEM.UNKNOWN)
      return { date:null, derivable:false, basis:null,
               why:"which item of the s.196 Table applies is not established, so the start of the two-year period cannot be fixed" };

    /* CL-1 (Phase 129, 12 September 2026) - CB_CTA.fvr_clock_from_client_purchase.
       Off, as shipped at Phase 50: the branches below, s.187A(9)(a). On: the
       CA26478 gloss - the period runs from the client's own acquisition
       whoever sat in between. The client's date must still be KNOWN; an
       unknown date is not derivable on this reading either (N4). */
    if(CB_CTA.fvr_clock_from_client_purchase){
      var own = parseDate(s.acquisition_date);
      if(own) return { date:own, derivable:true, basis:"client_acquisition",
                       why:"the two-year period has been run from your own completion date, whoever owned the property in between — a switched position (CB_CTA.fvr_clock_from_client_purchase) that stands only if a chartered tax adviser has answered it that way" };
      return { date:null, derivable:false, basis:"client_acquisition",
               why:"your completion date has not been given, so the two-year period cannot be fixed" };
    }

    /* Items 1 and 9: from the acquisition by the purchaser from the past
       owner - s.187A(9)(a). */
    if(iv === "no"){
      var a = parseDate(s.acquisition_date);
      if(a) return { date:a, derivable:true, basis:"client_acquisition",
                     why:"you bought directly from the owner who last claimed, so the two-year period runs from your own completion date (s.187A(9)(a))" };
      return { date:null, derivable:false, basis:"client_acquisition",
               why:"your completion date has not been given, so the two-year period cannot be fixed" };
    }

    var ivd = parseDate(s.intervening_owner_acquisition_date);
    if(ivd) return { date:ivd, derivable:true, basis:"intervening_acquisition",
                     why:"someone else owned the property between the last owner who claimed and you, so the two-year period runs from THEIR purchase date and not yours (s.187A(9)(a))" };

    return { date:null, derivable:false, basis:"intervening_acquisition",
             why:(iv === "yes")
               ? "someone else owned the property between the last owner who claimed and you. The two-year period runs from their purchase date, not yours, and that date is not yet known"
               : "whether anyone owned the property between the last owner who claimed and you has not been established. Until it is, the start of the two-year period cannot be fixed — and it is not safe to assume it is your own completion date" };
  }

  /* The window itself. open is true / false / null(not derivable). */
  function fvrWindow(s){
    s = s || {};
    var st = windowStart(s);
    if(!st.derivable)
      return { start:null, deadline:null, open:null, basis:st.basis, why:st.why };
    var deadline = twoYearsFrom(st.date);
    return { start:st.date, deadline:deadline, open:(ukDayOf(now(s)) <= deadline.toISOString().slice(0, 10)),
             basis:st.basis, why:st.why };
  }

  /* -------------------------------------------------------------------------
     A-4 - the disposal value statement requirement, s.187A(10) and (11).

     A third clock, and the one most often already expired by the time anybody
     looks: it runs from the past owner CEASING TO OWN, not from any sale.
     HMRC's CA26482 case is exactly this - an owner who discontinued, brought
     in a disposal value without selling, and sold years later by which time
     both this period and any election were long out of time.

     Satisfied only where the statement was made within two years of cessation
     AND the client has actually obtained it (s.187A(11), and s.187B(1) which
     puts the burden of producing it on the client).
     ------------------------------------------------------------------------- */
  function dvsAssess(s){
    s = s || {};

    if(s.dvs_statement === "no")
      return { outcome:OUT.NIL, value:null,
               why:"no written statement of the disposal value was made by the earlier owner. Where the disposal value statement requirement applies and no statement exists, s.187A(3)(c) treats the expenditure on those fixtures as nil",
               action:"none available — the two-year period for making the statement runs from that owner ceasing to own the fixtures and cannot be reopened" };

    if(s.dvs_statement !== "held")
      return { outcome:OUT.INDET, value:null,
               why:"a written statement of the disposal value from the earlier owner has not been produced. The law puts the burden of showing this on you (s.187B(1)), so the bottom of the range is shown as nil until it is obtained",
               action:"obtain the disposal value statement from the earlier owner, or their advisers — conveyancing file, CPSE replies, or the seller's own computations" };

    var cess = parseDate(s.past_owner_cessation_date);
    if(!cess)
      return { outcome:OUT.INDET, value:null,
               why:"a statement has been produced, but the date the earlier owner stopped owning the fixtures is not known, so it cannot be shown that the statement was made inside the two-year period s.187A(11) allows",
               action:"establish the date that owner ceased to own the fixtures — usually the title history" };

    var made = parseDate(s.dvs_statement_date);
    if(!made)
      return { outcome:OUT.INDET, value:null,
               why:"a statement has been produced, but it is not dated, so it cannot be shown to have been made inside the two-year period s.187A(11) allows",
               action:"establish the date the statement was made" };

    if(made > twoYearsFrom(cess))
      return { outcome:OUT.NIL, value:null,
               why:"the statement was made more than two years after that owner ceased to own the fixtures. s.187A(11) requires it inside that period, so the requirement is not satisfied and s.187A(3)(c) treats the expenditure on those fixtures as nil",
               action:"none available — the period cannot be extended, and an election is not an alternative on these facts" };

    var v = (s.dvs_stated_value === 0 || s.dvs_stated_value) ? +s.dvs_stated_value : null;
    if(v === null || isNaN(v))
      return { outcome:OUT.INDET, value:null,
               why:"the statement was made in time, but the figure it states has not been captured, so the cap it sets cannot be sized",
               action:"read the disposal value off the statement" };

    return { outcome:OUT.CAP_DV, value:v,
             why:"the earlier owner made a written statement of the disposal value within two years of ceasing to own the fixtures, and you have obtained it. The requirement is satisfied and your claim on those fixtures is capped at the figure it states",
             action:null };
  }

  /* -------------------------------------------------------------------------
     F4 / row A-F12 - was a relevant apportionment made inside the period?

     Returns true, or null. NEVER false: the absence of a valid election does
     not decide the requirement against the client, because the tribunal route
     at s.187A(7)(a) and the statements route at s.187A(6)(b) both remain, and
     the second of those is defect A-2 and is not built. null therefore means
     "not settled here", and the caller falls through to the window analysis.

     Module C owns whether the document is a valid election; this only asks
     whether the answer it reached satisfies s.187A. Both CAP-ELECT and NOMINAL
     do - a nominal election is valid, and CB_ELECTION records in terms that it
     satisfies the fixed value requirement.
     ------------------------------------------------------------------------- */
  /* -----------------------------------------------------------------------
     A-3 (12921346994), switch CB_CTA.fvr_requires_past_owner_claim, B-Q4.

     THE DEFECT. s.187A(5) hangs the fixed value requirement on the past owner
     having been REQUIRED TO BRING A DISPOSAL VALUE INTO ACCOUNT under item 1,
     5 or 9 of the s.196 Table. A past owner who never claimed brings no
     disposal value into account, so on that reading the requirement never
     applies and the engine should not be running a two-year clock at all.
     Today the engine asks the fixed-value questions of anyone with an
     entitled past owner, claimed or not. Money: UNDERSTATES claims.

     Fires only on a KNOWN "they never claimed", and only where no earlier
     entitled owner sits further back who might have. Unknown leaves the
     requirement in force, in line with the rest of this module.

     THIS SAYS NOTHING ABOUT THE POOLING REQUIREMENT. s.187A(4) is a different
     subsection on different facts and the argument that an entitled owner who
     never pooled takes the claim to nil (R-B1, board item 12829984165 series)
     is untouched by this switch and is not decided here.
     ----------------------------------------------------------------------- */
  function pastOwnerBroughtNoDisposalValue(s){
    s = s || {};
    if(s.prior_owner_claimed !== "no") return false;      /* unknown never relieves */
    if(s.earlier_entitled_owner === "yes") return false;   /* someone further back might have */
    return true;
  }

  /* -------------------------------------------------------------------------
     PHASE 154a1 (line 13), 4 October 2026 — R-B1, THE POOLING REQUIREMENT
     (s.187A(4)). The harness's oldest xfail (Suite G, C1), logged by Phase 2.

     THE DEFECT. A purchase from a seller who could claim but never did got the
     whole range with no cap and no flag: the flows applied s.187A only where
     the seller was KNOWN to have claimed, and a seller who never claimed never
     pooled. Rulebook B branch C, row C1: an entitled past owner who did not
     pool, where the requirement is in force, takes the claim to NIL - for this
     buyer and every later one (s.187A(3)). Rulebook A Addendum 1, F1: this is
     asked FIRST, before the fixed value requirement, because the reason for a
     nil differs and the report must name it.

     THE READING, AND WHAT IT LEANS ON.
       - Only a seller KNOWN to have been able to claim (prior_owner_entitled
         "yes"). An unknown entitlement is unchanged here.
       - A claim is a pooling (s.202(3)), so a seller who claimed has pooled
         and the fixed value requirement takes over, as before. There is no
         separate "pooled" answer yet (Rulebook B, defect 9): "never claimed"
         is read as "never pooled".
       - The requirement is in force where the seller stopped owning the
         fixtures after April 2014 (FA 2012 Sch 10 para 13(2),
         poolingRequirementInForce). A KNOWN earlier date takes it out of force
         (branch D) and nothing changes. An UNKNOWN date leaves it in force -
         but then the answer is unresolved with nil at the bottom (row C9's
         treatment), never a firm nil, because the date could clear it.
       - Never claimed, date known and after April 2014: NIL.
       - Never claimed, date not known: INDET, nil at the bottom.
       - Claim history "not sure" or never asked: INDET, nil at the bottom
         (row C9). N4: an unknown claim history never relieves - it gets the
         same unresolved answer whether it was "not sure" or absent.
     The seller may still pool: in a tax period that began on or before the
     day it sold (s.187A(4)), which includes the period of the sale, while that
     return can be amended. The words say what would satisfy it.
     ------------------------------------------------------------------------- */
  var POOLING_WOULD_SATISFY = "This is met only if the seller put what it spent on these fixtures into its capital allowances pool in a tax period that began on or before the day it sold them to you (s.187A(4)). A seller that has not done so may still be able to, by amending its tax return for the period of the sale while that return can still be amended. Ask the seller for its replies to the standard property enquiries on capital allowances, and for the tax computation that shows the pool.";

  function poolingAssess(s){
    s = s || {};
    if(s.prior_owner_entitled !== "yes") return null;
    if(s.prior_owner_claimed === "yes") return null;
    if(regimeOff(s)) return null;
    var known = !!parseDate(s.past_owner_cessation_date);
    if(known && !poolingRequirementInForce(s)) return null;
    var di = disposalItem(s);
    if(s.prior_owner_claimed === "no" && known)
      return { outcome:OUT.NIL, item:di.item, track:TRACK.UNKNOWN, pooling:true, requirement:"POOLING",
               why:"you have told us the seller was a tax-paying business that never claimed capital allowances on these fixtures, so it never pooled what it spent on them, and it stopped owning them after April 2014, when the requirement to pool first applies. If that is right, the fixtures claim on this purchase is nil, for you and for anyone who buys from you",
               action:POOLING_WOULD_SATISFY };
    return { outcome:OUT.INDET, item:di.item, track:TRACK.UNKNOWN, pooling:true, requirement:"POOLING",
             why:(s.prior_owner_claimed === "no"
               ? "you have told us the seller was a tax-paying business that never claimed capital allowances on these fixtures, so it never pooled what it spent on them. If it stopped owning them after April 2014 the fixtures claim on this purchase is nil, and we do not yet know when it stopped owning them"
               : "the seller was a tax-paying business that could have claimed capital allowances on these fixtures, and whether it ever did, and so whether it pooled what it spent on them, is not known. If it never did, the fixtures claim on this purchase may be nil"),
             action:POOLING_WOULD_SATISFY + (known ? "" : " And tell us the date the seller stopped owning the property.") };
  }

  /* -----------------------------------------------------------------------
     A-2 (12921346993), switch CB_CTA.s187a_6b_statements_route, A-Q8.

     THE DEFECT. The engine offers two ways of satisfying the fixed value
     requirement — a joint election (s.187A(7)(b)) and a tribunal application
     (s.187A(7)(a)) — and both die when the two-year period closes. s.187A(6)(b)
     is a THIRD route, available where the person who acquired the fixtures
     from the past owner was NOT entitled to claim, and satisfied by the two
     written statements s.187A(8) describes. IT HAS NO TIME LIMIT. A closed
     window is therefore not the end of the claim. Money: UNDERSTATES claims.

     Satisfied only where BOTH facts are positively established: the owner in
     between was never able to claim, AND the client actually holds the
     statements. s.187B(1) puts the burden of producing them on the client, so
     "there probably were some" is not enough and does not relieve.
     ----------------------------------------------------------------------- */
  function statementsRoute(s){
    s = s || {};
    if(!CB_CTA.s187a_6b_statements_route)
      return { available:false, satisfied:false, why:null };
    if(s.intervening_owner_never_entitled !== "yes")
      return { available:false, satisfied:false,
               why:"the route at s.187A(6)(b) is only open where the owner in between was never able to claim, and that has not been established" };
    if(s.s187a_8_statements === "held")
      return { available:true, satisfied:true,
               why:"the owner in between was never able to claim capital allowances on these fixtures, and you hold the two written statements s.187A(8) requires. That route has no time limit, so the fixed value requirement is satisfied even though the two-year period has closed" };
    return { available:true, satisfied:false,
             why:"the owner in between was never able to claim, which opens the route at s.187A(6)(b) \u2014 and that route has no deadline. It is satisfied by two written statements under s.187A(8), which have not been produced. The burden of producing them is yours (s.187B(1)), so the bottom of the range stays at nil until they are",
             action:"obtain the two written statements under s.187A(8) \u2014 one from the owner in between and one from the owner who last claimed. There is no deadline on this route, so it remains available however long ago the sale was" };
  }

  function relevantApportionmentMade(s){
    s = s || {};
    if(s.__apportionment) return s.__apportionment(s);        /* test hook */
    if(typeof CB_ELECTION === "undefined") return null;
    if(interveningOwner(s) !== "no") return null;             /* A-1 guard */
    var el = CB_ELECTION.assess(s);
    if(el.outcome === CB_ELECTION.OUT.CAP_ELECT || el.outcome === CB_ELECTION.OUT.NOMINAL) return true;
    return null;
  }

  /* -------------------------------------------------------------------------
     assess - the decision order of the rulebook, F0 to F7, in that order and
     for the reasons the rulebook gives for the order.
     ------------------------------------------------------------------------- */
  function assess(s){
    s = s || {};

    var di = disposalItem(s);
    var pooling = poolingRequirementInForce(s);

    /* F0 - is there a past owner at all? */
    if(s.prior_owner_entitled === "no" && s.earlier_entitled_owner === "no")
      return { outcome:OUT.OFF, item:di.item, track:TRACK.UNKNOWN, pooling:pooling,
               why:"nobody in the ownership history was ever able to claim capital allowances on these fixtures, so the second-hand fixtures conditions in s.187A do not apply at all",
               action:"s.185 can still cap the claim if an earlier owner did claim — that is assessed separately" };

    if(regimeOff(s))
      return { outcome:OUT.OFF, item:di.item, track:TRACK.UNKNOWN, pooling:pooling,
               why:"the owner who last claimed had already stopped owning the fixtures before the second-hand fixtures rules came in (FA 2012 Sch 10 para 13(1)), so s.187A does not apply to this purchase",
               action:"s.185 can still cap the claim at the disposal value that owner brought into account — that is assessed separately" };

    /* F1 - PHASE 154a1 (line 13): the pooling requirement, BEFORE the fixed
       value requirement and before the A-3 switch (Rulebook A Addendum 1, F1
       before F2). A past owner who never pooled takes the claim to nil
       whichever reading of the fixed value requirement is switched on, so the
       A-3 switch cannot reach a case this decides. poolingAssess, above. */
    var pooled = poolingAssess(s);
    if(pooled) return pooled;

    /* A-3 — the fixed value requirement needs a past owner who was required to
       bring a disposal value into account. OFF by default; switch
       CB_CTA.fvr_requires_past_owner_claim, waits on B-Q4. */
    if(CB_CTA.fvr_requires_past_owner_claim && pastOwnerBroughtNoDisposalValue(s))
      return { outcome:OUT.OFF, item:di.item, track:TRACK.UNKNOWN, pooling:pooling,
               switched:"fvr_requires_past_owner_claim",
               why:"the owner before you never actually claimed capital allowances on these fixtures, so they never had to bring a disposal value into account for them. The requirement to fix the value between the two of you is a requirement about that disposal value, so on this reading it does not apply to your purchase at all",
               action:"this does NOT decide the separate question of whether that owner was required to have pooled the expenditure first (s.187A(4)) \u2014 that is assessed on its own facts. s.185 can still cap the claim if an earlier owner did claim." };


    /* F4 - has a relevant apportionment ALREADY been made? Row A-F12.
       This limb comes before the track fork on purpose. A valid joint election
       is only available on s.196 Table items 1, 5 and 9 (Rulebook C row E-A4:
       no election is available at all on items 2 and 3), so a valid election
       both places the case on the fixed value track AND satisfies it, without
       anyone having to answer how the past owner ceased to own.

       THE INTERVENING-OWNER GUARD IS THE WHOLE OF A-1 IN ONE LINE. The
       election the client holds is the one from THEIR purchase. Where someone
       sits between them and the past owner, the relevant 2 year period ran
       from that other purchase, and an election in time under s.201(1) can be
       out of time for s.187A(7) purposes - the two provisions run from
       different events and coincide only in the direct two-party case
       (Rulebook A Addendum 1, source discrepancy 3). So the election is
       allowed to settle the position only where nobody is in between. */
    if(relevantApportionmentMade(s) === true)
      return { outcome:OUT.SATIS, item:di.item, track:TRACK.FVR, pooling:pooling,
               why:"the value of the fixtures was fixed by a joint election made with the seller within the period the law allows, so the fixed value requirement is met",
               action:null };

    /* F2 / A-6 - which requirement applies. Unknown is its own answer and is
       never resolved into the fixed value track by default. */
    if(di.track === TRACK.UNKNOWN && di.switched)
      return { outcome:OUT.INDET, item:di.item, track:TRACK.UNKNOWN, pooling:pooling,
               switched:di.switched,
               why:di.why + ". The two requirements lead to different tests on different clocks and one of them returns nil, so the bottom of the range is shown as nil until this is established",
               action:di.action };
    if(di.track === TRACK.UNKNOWN)
      return { outcome:OUT.INDET, item:di.item, track:TRACK.UNKNOWN, pooling:pooling,
               why:di.why + ". The two lead to different tests on different clocks and one of them returns nil, so the bottom of the range is shown as nil until this is established",
               action:"establish how the earlier owner stopped owning the fixtures — CPSE replies, the title history, or that owner's own computations" };

    /* F6 / A-4 - the disposal value statement track. */
    if(di.track === TRACK.DVS){
      var d = dvsAssess(s);
      return { outcome:d.outcome, item:di.item, track:TRACK.DVS, pooling:pooling,
               value:d.value, why:di.why + ". " + d.why, action:d.action };
    }

    /* F3 / F4 / A-1 - the fixed value track. The window start date, not the
       client's impression of it. */
    var w = fvrWindow(s);

    if(w.open === null)
      return { outcome:OUT.INDET, item:di.item, track:TRACK.FVR, pooling:pooling, window:w,
               why:w.why + ", so it cannot yet be said whether the route to fixing the value is still open. The bottom of the range is shown as nil until it is",
               action:"obtain the title history for the property so the relevant purchase date can be established (Land Registry title register and price paid data)" };

    /* A-2 — where the statements route is open the client is told about THREE
       routes, not two, and told that one of them does not expire. A corrected
       number under wording that still says "two routes, both with a deadline"
       would send the client to act on the wrong urgency. */
    var __sr = statementsRoute(s);

    if(w.open === true){
      if(__sr.available)
        return { outcome:OUT.LIVE, item:di.item, track:TRACK.FVR, pooling:pooling, window:w,
                 switched:"s187a_6b_statements_route",
                 why:w.why + ", and that period has not yet expired — the value can still be fixed by a joint election or by an application to the tribunal before it does. There is also a third route open to you: because the owner in between was never able to claim, two written statements under s.187A(8) will satisfy the requirement, and that route has no deadline at all",
                 action:"agree a joint election or lodge a tribunal application inside the remaining period; and in parallel obtain the two written statements under s.187A(8), which stay available after the period closes" };
      return { outcome:OUT.LIVE, item:di.item, track:TRACK.FVR, pooling:pooling, window:w,
               why:w.why + ", and that period has not yet expired — the value can still be fixed by a joint election, or by an application to the tribunal made before it does",
               action:"act inside the remaining period: agree a joint election with the other party, or lodge a tribunal application before the deadline" };
    }

    /* Closed. NOT settled as nil: s.187A(6)(b) is a third satisfaction route
       with no time limit. With CB_CTA.s187a_6b_statements_route OFF — the
       default — the route is not assessed and the outcome stays INDET, exactly
       as before Phase 51: returning NIL would decide A-2 against the client
       without anyone having ruled on it. With the switch ON the route is
       assessed, and where it is satisfied it settles the requirement. */
    if(__sr.satisfied)
      return { outcome:OUT.SATIS, item:di.item, track:TRACK.FVR, pooling:pooling, window:w,
               switched:"s187a_6b_statements_route",
               why:__sr.why, action:null };

    if(__sr.available)
      return { outcome:OUT.INDET, item:di.item, track:TRACK.FVR, pooling:pooling, window:w,
               switched:"s187a_6b_statements_route",
               why:w.why + ", and that period has now closed. " + __sr.why,
               action:__sr.action };

    /* PHASE 159d (C27) — A DIRECT PURCHASE, THE PERIOD CLOSED, NOTHING FIXING THE VALUE: NIL. The s.187A(6)(b) route
       needs an owner IN BETWEEN who could never claim; where the client bought straight from an owner KNOWN to have claimed there
       is no such owner, so that route cannot open, and a tribunal application had to be made inside the period. Unless
       one was (lodged in time and undetermined), the requirement is not met and the fixtures are nil (s.187A(3)). OUR
       READING, put to the tax adviser; it narrows question 250's "a referral, not nil" to a purchase with an owner in
       between. Live: it can only close a claim. */
    var __trib = parseDate(s.tribunal_application_date);
    var __tribInTime = __trib && w.deadline && __trib <= w.deadline && s.tribunal_status === "undetermined";
    if(interveningOwner(s) === "no" && s.prior_owner_claimed === "yes" && !__tribInTime)
      return { outcome:OUT.NIL, item:di.item, track:TRACK.FVR, pooling:pooling, window:w,
               why:w.why + ", and that period has now closed with nothing on record fixing the value. You bought straight from the owner who claimed, so the route under s.187A(6)(b), which needs an owner in between who could never claim, is not open. The fixed value requirement is not met, and the spend on the fixtures counts as nil (s.187A(3))",
               action:"none available on these facts, unless a tribunal application was made inside the two years (s.187A(7)(a)) or an election was made in time and has not been recorded" };

    return { outcome:OUT.INDET, item:di.item, track:TRACK.FVR, pooling:pooling, window:w,
             why:w.why + ", and that period has now closed with nothing on record fixing the value. A further route exists under s.187A(6)(b) where the owner in between was never able to claim, and that route has no time limit — so this is not yet a settled nil, but the bottom of the range is shown as nil",
             /* PHASE 53: 'action' is rendered to the CLIENT, in the "Why a
                specialist needs to look" panel. It carried an internal board
                item number and a rulebook section reference. One string was
                doing two jobs for two audiences; 'ref' is now the internal
                one and is never rendered. The handoff is still traceable —
                it is traceable in the field built for it. */
             action:"establish whether the owner in between was able to claim, and whether the two written statements under s.187A(8) can be obtained — this needs specialist and chartered tax adviser review",
             ref:"A-2, switch CB_CTA.s187a_6b_statements_route — Rulebook A Addendum 1 Group 4; board item 12921346993" };
  }

  /* Apply the assessment to the qualifying-expenditure range. Mirrors
     CB_ELECTION.applyCap, including its convention that a conservative floor
     is expressed by dropping the bottom of the range to nil rather than by
     collapsing the figure. */
  function applyOutcome(a, lo, hi, A, flag){
    switch(a.outcome){

      case OUT.OFF:
        A && A.push("the second-hand fixtures conditions do not apply to this purchase — " + a.why);
        flag && flag("s.187A OFF — " + a.why + ". " + (a.action || ""));
        return [lo, hi];

      case OUT.SATIS:
        /* The range is already capped by CB_ELECTION and must not be touched
           again here. Only the reason is added, because "the requirement was
           satisfied" and "the requirement never applied" are different answers
           that were previously indistinguishable in the output. */
        A && A.push("the second-hand fixtures condition on fixing the value is met — " + a.why);
        return [lo, hi];

      case OUT.CAP_DV:
        A && A.push("your claim on those fixtures is capped at the disposal value the earlier owner stated");
        flag && flag("DISPOSAL VALUE STATEMENT held and in time — capped at the stated figure (s.187A(10)-(11))");
        return [Math.min(lo, a.value), Math.min(hi, a.value)];

      case OUT.NIL:
        /* PHASE 154a1 (line 13): a nil names the requirement that failed (Rulebook A Addendum 1, the report). */
        if(a.requirement === "POOLING"){
          A && A.push("the fixtures claim on this purchase is nil, because the seller never pooled what it spent on them — " + a.why);
          flag && flag("s.187A(4) POOLING REQUIREMENT NOT MET — NIL (s.187A(3)) — " + a.why + ". " + (a.action || ""));
          return [0, 0];
        }
        A && A.push("the fixtures the earlier owner disposed of are nil — " + a.why);
        flag && flag("s.187A(3)(c) NIL — " + a.why + (a.action ? " " + a.action : ""));
        return [0, 0];

      case OUT.LIVE:
        A && A.push("there is still time to fix the value of these fixtures, and the figure above assumes that gets done — " + a.why);
        flag && flag("LIVE OPPORTUNITY (s.187A(7)) — " + (a.action || ""));
        return [lo, hi];

      default: /* INDET */
        A && A.push("this cannot be settled on what is known so far, so the bottom of the range is shown as nil — " + a.why);
        flag && flag((a.requirement === "POOLING" ? "s.187A(4) POOLING POSITION UNPROVEN — " : "s.187A POSITION UNPROVEN — ")
          + a.why + (a.action ? (a.requirement === "POOLING" ? ". " : " ") + a.action : ""));
        return [0, hi];
    }
  }

  /* PHASE 157a, 6 October 2026 - THE SELLER WHOSE ENTITLEMENT IS NOT KNOWN, AND
     THE WORDS FOR ONE WHO NEVER CLAIMED (from Phase 154a1 line 13(b); Rulebook
     B sections 5 and 6). Stage 3 of four flows (care homes, dental, GP, private
     hospital; supported living has no best-case step) read "never claimed" as
     the best case whatever the seller was, and said "no prior entitlement" of
     a seller the client had called a tax-paying business.
       - Entitlement "not sure" or never asked, and no claim known (never
         claimed, "not sure" or never asked - knowing less must never give a
         better floor than knowing it never claimed): Rulebook B cannot
         tell branch B (a seller never able to claim: a full apportionment) from
         branch C (able, never pooled: nil). Undetermined, so the bottom of the
         range is nil, with a flag (N4: "not sure" and absent the same).
       - Entitlement KNOWN, never claimed: the figure is unchanged (the pooling
         requirement, applied after Stage 3, decides the C cases), and the words
         say what is actually known - including branch D, a seller that stopped
         owning between April 2012 and April 2014, and A4, before April 2012. */
  var UNKNOWN_SELLER_WORDS = "whether the seller was able to claim capital allowances on these fixtures is not yet known. If it was not, a full apportionment may be available; if it was, and it never claimed, the fixtures claim on this purchase may be nil. Until we know, the bottom of the range is nil";
  var UNKNOWN_SELLER_FLAG = "SELLER'S ENTITLEMENT NOT KNOWN, AND NO CLAIM BY IT KNOWN (Rulebook B, branches B and C): a seller never able to claim leaves a full apportionment (B1); a seller able to claim that never pooled leaves nil (C1). The bottom of the range is nil until the seller's position is established, usually from its replies to the standard property enquiries on capital allowances (CPSE)";
  function neverClaimedWords(s){
    s = s || {};
    var known = !!parseDate(s.past_owner_cessation_date);
    if(known && regimeOff(s))
      return "you have told us the seller was a tax-paying business that never claimed capital allowances on these fixtures, and it stopped owning them before April 2012, before the second-hand fixtures rules began. On the information given a full apportionment is available, subject to confirming the earlier ownership chain (s.185)";
    if(known && !poolingRequirementInForce(s))
      return "you have told us the seller was a tax-paying business that never claimed capital allowances on these fixtures, and it stopped owning them between April 2012 and April 2014, before it had to pool what it spent on them. So it brought no value into account that had to be fixed with you, and on the information given a full apportionment is available, subject to confirming the earlier ownership chain (s.185)";
    return "you have told us the seller was a tax-paying business that never claimed capital allowances on these fixtures. What that leaves depends on when it stopped owning them: after April 2014 it had to pool what it spent first, and the pooling requirement below decides it";
  }

  /* PHASE 157a, 6 October 2026 - THE CESSATION DATE COMES FIRST (from 154a1
     line 13(a)). poolingAssess reads the date the seller stopped owning, so it
     must be known before the sector's fixed-value question and the questions
     above can be hidden on a nil. It was the fourth question of the block,
     after 14po, 14pol and 14pold, and the block came after x14fvr in all five
     sectors. Each sector now asks it on its own, just before x14fvr, with the
     same cfg it gives questions(); nothing else moves, so x14fvr still comes
     before x14iv, as AF3 needs.
     A-5 - the date both FA 2012 transitionals and the A-4 clock read. */
  function cessation(cfg){
    var p = cfg.prefix, g = cfg.group, rawGate = cfg.gate;
    var flag = cfg.flag || function(){};
    return [
      {id:p+"14pod", group:g, type:"date", optional:true,
       ask:"On what date did that earlier owner stop owning the property?",
       help:"Leave it blank if you don’t know. This date does real work: it decides whether the second-hand fixtures rules apply to your purchase at all, and where a written statement of value is needed it is the date the deadline for that statement runs from. It is on the Land Registry title register.",
       /* PHASE 154a1 (line 13): the caller's own gate, never the A-3 one. This
          date also decides whether the pooling requirement is in force
          (poolingAssess), which A-3 does not touch - so a seller who never
          claimed is still asked it with that switch on. Switch off, the two
          gates are the same and the flow is unchanged. */
       showIf:rawGate,
       onSet:(s,v)=>{ s.past_owner_cessation_date=v||null;
         if(!v) flag(s,"Past owner’s cessation of ownership date not captured — the FA 2012 Sch 10 para 13(1) and 13(2) transitionals and the s.187A(11) statement deadline all run from it. Both transitionals are treated as NOT applying until it is known (A-5)"); } }
    ];
  }

  /* PHASE 157a: true only where poolingAssess gives NIL - the case the
     questions after the cessation date cannot change. */
  function poolingNil(s){
    var p = poolingAssess(s);
    return !!(p && p.outcome === OUT.NIL);
  }

  /* -------------------------------------------------------------------------
     The client-facing questions, defined once rather than five times.

     EVERY ONE OF THESE IS ANSWERABLE BY A LAY PERSON. None of them names a
     Table item, a subsection or a requirement. They ask what happened, who
     sold what to whom, and what is written on a document the client is
     holding; the statutory classification is derived above.

     cfg: { prefix, group, gate, flag }
     ------------------------------------------------------------------------- */
  function questions(cfg){
    var p = cfg.prefix, g = cfg.group, rawGate = cfg.gate;
    var flag = cfg.flag || function(){};

    /* A-3 (12921346994) — the question-flow half of the same defect. On the
       reading behind CB_CTA.fvr_requires_past_owner_claim the whole s.187A
       block is beside the point where the past owner never claimed, so it is
       not asked. With the switch OFF the gate is exactly the caller’s, which
       is today’s flow, question for question. */
    var gate = function(s){
      if(!rawGate(s)) return false;
      if(CB_CTA.fvr_requires_past_owner_claim && pastOwnerBroughtNoDisposalValue(s)) return false;
      /* PHASE 157a (from 154a1 line 13(a)): a seller KNOWN able to claim, who
         never claimed and stopped owning after April 2014, already takes the
         claim to nil (poolingAssess, F1). Nothing these questions could add
         changes that, so they are not asked. Only a NIL hides them: "not
         sure", or a date not given, leaves the position open and they are
         asked as before (N4). */
      if(poolingNil(s)) return false;
      return true;
    };
    var ivAsked = function(s){ return gate(s) && interveningOwner(s) !== "no"; };

    return [

      /* A-6 - the fork in the statute, asked as five things that can happen
         to a building. */
      {id:p+"14po", group:g, type:"single",
       ask:"How did that earlier owner — the last one who could have claimed — stop owning the fixtures?",
       help:"This decides which of two quite different sets of rules applies to your claim, and they have different deadlines. If you don’t know, say so — guessing here is worse than not knowing, and it is usually answered from the title history or the pre-contract enquiries.",
       opts:[["sold_market","They sold the property in a normal sale"],
             ["sold_undervalue","They transferred it for less than it was worth — a gift, a family or group transfer, or at a discount"],
             ["new_lease_premium","They granted a new lease to someone who paid a lump sum for it"],
             ["ceased_no_sale","They stopped owning the fixtures some other way, without selling — a lease of theirs ended, for example"],
             ["discontinued_trade","They permanently stopped trading from the property but kept it"],
             ["unsure","Not sure"]],
       showIf:gate,
       onSet:(s,v)=>{ s.past_owner_disposal_mode = (v==="unsure") ? null : v;
         if(v==="unsure") flag(s,"How the past owner ceased to own the fixtures is not established — this decides between the fixed value requirement (s.187A(5)-(9)) and the disposal value statement requirement (s.187A(10)-(11)), which are different tests on different clocks. Obtain CPSE replies / title history (A-6)");
         if(v==="sold_undervalue"||v==="ceased_no_sale"||v==="discontinued_trade") flag(s,"Disposal value statement requirement in point (s.187A(10)-(11)) — no election is available on these facts and the two-year period runs from that owner CEASING TO OWN, not from any later sale (A-4)"); } },

      {id:p+"14pol", group:g, type:"single",
       ask:"When that lease was granted, did the two of them make a joint election fixing the value of the fixtures?",
       help:"This is a specific document signed by both the landlord and the incoming tenant at the time. It is the single fact that decides which set of rules applies to the lease.",
       opts:[["yes","Yes — there was a joint election"],
             ["no","No — there was no such election"],
             ["unsure","Not sure"]],
       showIf:(s)=> gate(s) && s.past_owner_disposal_mode==="new_lease_premium",
       onSet:(s,v)=>{ s.past_owner_s183_election = (v==="unsure") ? null : v;
         if(v==="unsure") flag(s, CB_CTA.lease_premium_not_item9
           ? "Whether a s.183 election was made on the past owner’s lease is unknown — with one it is s.196 Table item 5 and the two-year period runs from the grant; without one, which Table item applies is not established (a switched position, CB_CTA.lease_premium_not_item9) (A-6)"
           : "Whether a s.183 election was made on the past owner’s lease is unknown — it decides between s.196 Table item 5 and item 9, and so which date starts the two-year period (A-6)"); } },

      {id:p+"14pold", group:g, type:"date",
       ask:"On what date was that lease granted?",
       help:"The clock for fixing the fixtures value runs from this date — not from when you bought.",
       showIf:(s)=> gate(s) && s.past_owner_disposal_mode==="new_lease_premium",
       onSet:(s,v)=>s.past_owner_lease_grant_date=v||null },

      /* A-1 - the fact that moves the clock off the client's own date. */
      {id:p+"14iv", group:g, type:"single",
       ask:"Between that earlier owner and you, did anyone else own the property?",
       help:"This matters more than it sounds. The deadline for fixing the fixtures value doesn’t run from your purchase — it runs from the purchase made by whoever bought from that earlier owner. If someone sat in between, the deadline may have come and gone before you were involved at all. Developers, charities, housing associations and property-holding companies are the usual ones.",
       opts:[["no","No — I bought directly from them"],
             ["yes","Yes — someone else owned it in between"],
             ["unsure","Not sure / I don’t know the history that far back"]],
       showIf:ivAsked,
       onSet:(s,v)=>{ s.intervening_owner = (v==="unsure") ? null : v;
         if(v!=="no") flag(s,"Intervening owner between the past owner and the client — s.187A(9) runs the two-year period from THAT purchaser’s acquisition, not the client’s. Obtain the Land Registry title register and price paid history before any window is described to the client as open (A-1)"); } },

      {id:p+"14ivd", group:g, type:"date", optional:true,
       ask:"If you know it, on what date did that in-between owner buy the property?",
       help:"Leave it blank if you don’t know — a specialist can trace it from the title history. We will not assume your own purchase date here, because on these facts it is the wrong one and assuming it would overstate what you can still do.",
       showIf:(s)=> ivAsked(s) && s.intervening_owner==="yes",
       onSet:(s,v)=>s.intervening_owner_acquisition_date=v||null },

      /* A-4 - the statement, its date and its figure. */
      {id:p+"14dvs", group:g, type:"single",
       ask:"Do you have a written statement from that earlier owner setting out the value they brought into their own tax figures for the fixtures?",
       help:"This is a specific document, not a clause in the contract and not a recollection. Where it is needed, it is the only thing that keeps the claim alive on those fixtures — without it the law treats your spend on them as nil. It is usually in the conveyancing file or with the other side’s advisers.",
       opts:[["held","Yes — I have the statement"],
             ["exists_not_held","I think there was one, but I don’t have it"],
             ["no","No statement was ever made"],
             ["unsure","Not sure"]],
       showIf:(s)=> gate(s) && disposalItem(s).track===TRACK.DVS,
       onSet:(s,v)=>{ s.dvs_statement=v;
         if(v==="exists_not_held") flag(s,"Obtain the s.187A(8)/(11) disposal value statement — conveyancing file or counterparty’s advisers. The burden of producing it is the client’s (s.187B(1)) (A-4)");
         if(v==="unsure") flag(s,"Disposal value statement position unestablished — the claim on those fixtures cannot be sized until it is (A-4)");
         if(v==="no") flag(s,"NO DISPOSAL VALUE STATEMENT — s.187A(3)(c) treats the expenditure on those fixtures as nil, and the period for making one cannot be reopened (A-4)"); } },

      {id:p+"14dvsd", group:g, type:"date",
       ask:"On what date was that statement made?",
       help:"Read it off the document. It only counts if it was made within two years of that owner ceasing to own the property — a statement made later does not satisfy the requirement, however accurate it is.",
       showIf:(s)=> gate(s) && s.dvs_statement==="held",
       onSet:(s,v)=>s.dvs_statement_date=v||null },

      {id:p+"14dvsv", group:g, type:"currency",
       ask:"What disposal value does that statement give for the fixtures?",
       help:"Read the figure off the document. Your claim on those fixtures is capped at it.",
       showIf:(s)=> gate(s) && s.dvs_statement==="held",
       onSet:(s,v)=>s.dvs_stated_value=(v===0||v)?v:null },

      /* A-2 (12921346993) — THE TWO QUESTIONS THAT ARE NOT ASKED TODAY.
         The third satisfaction route at s.187A(6)(b) turns on facts nobody is
         currently asked for, so flipping the switch without these would leave
         a route that can never fire. Both are shown ONLY when
         CB_CTA.s187a_6b_statements_route is on, so with the switch off the
         flow is unchanged, question for question. */
      {id:p+"14ivne", group:g, type:"single",
       ask:"Was that in-between owner ever able to claim capital allowances on the fixtures themselves?",
       help:"Some owners never can \u2014 a charity, a pension fund, a local authority, a housing association, or a landlord letting homes. If the owner in between was one of those, there is a route to fixing the value that has NO deadline, even if the usual two-year period has long gone.",
       opts:[["yes","Yes \u2014 they could have claimed"],
             ["no","No \u2014 they were never able to claim"],
             ["unsure","Not sure"]],
       showIf:(s)=> CB_CTA.s187a_6b_statements_route && ivAsked(s) && interveningOwner(s)!=="no",
       onSet:(s,v)=>{ s.intervening_owner_never_entitled = (v==="no") ? "yes" : (v==="yes" ? "no" : null);
         if(v==="unsure") flag(s,"Whether the in-between owner was able to claim is unknown \u2014 it decides whether the no-deadline route at s.187A(6)(b) is open, which is the only route left once the two-year period has closed (A-2)"); } },

      {id:p+"14st8", group:g, type:"single",
       ask:"Do you have written statements from BOTH of those owners about the fixtures?",
       help:"Two documents, not one: a statement from the owner who last claimed and a statement from the owner in between. Together they fix the value without an election and without a tribunal, and there is no time limit on obtaining them.",
       opts:[["held","Yes \u2014 I have both"],
             ["exists_not_held","I think they exist, but I don\u2019t have them"],
             ["no","No such statements were made"],
             ["unsure","Not sure"]],
       showIf:(s)=> CB_CTA.s187a_6b_statements_route && gate(s) && s.intervening_owner_never_entitled==="yes",
       onSet:(s,v)=>{ s.s187a_8_statements = v;
         if(v!=="held") flag(s,"Obtain the two written statements under s.187A(8) \u2014 this route has NO deadline and is the only one left once the two-year period has closed. The burden of producing them is the client\u2019s (s.187B(1)) (A-2)"); } }
    ];
  }

  return { ITEM:ITEM, TRACK:TRACK, OUT:OUT,
           disposalItem:disposalItem,
           commencementDate:commencementDate, regimeOff:regimeOff,
           poolingRequirementInForce:poolingRequirementInForce,
           interveningOwner:interveningOwner,
           windowStart:windowStart, fvrWindow:fvrWindow,
           dvsAssess:dvsAssess, relevantApportionmentMade:relevantApportionmentMade,
           pastOwnerBroughtNoDisposalValue:pastOwnerBroughtNoDisposalValue,
           poolingAssess:poolingAssess, poolingNil:poolingNil,
           UNKNOWN_SELLER_WORDS:UNKNOWN_SELLER_WORDS, UNKNOWN_SELLER_FLAG:UNKNOWN_SELLER_FLAG, neverClaimedWords:neverClaimedWords,
           statementsRoute:statementsRoute,
           assess:assess, applyOutcome:applyOutcome,
           cessation:cessation, questions:questions };
})();


/* ===========================================================================
   CB_REGISTRY — the derivation layer.  PHASE 67.

   THE RULE THIS MODULE EXISTS TO ENFORCE: never ask for something a register
   holds — ask the user to confirm it.

   The four registers were named in both journey documents 76 times before this
   module existed, and neither document DERIVED anything from them. They were
   cited as sources in the output and never used to skip a question. That is the
   whole condensation opportunity and this is where it is taken.

   WHAT THIS MODULE IS NOT. It is not a connector. Nothing here makes a network
   call, and no API key appears anywhere in this file. It is the layer that
   CONSUMES a bundle of register responses and decides, field by field, whether
   we now hold an answer good enough to put in front of the user for
   confirmation — or whether we must still ask. The connectors are the
   developer's Block C work; this is the contract they fill.

   THREE THINGS THAT ARE LOAD-BEARING AND WILL LOOK LIKE OVER-ENGINEERING:

   1. A MISSING REGISTER VALUE FALLS BACK TO ASKING, ALWAYS. It never falls back
      to a default, a mean, or a guess. That is N4 and it is also the
      non-functional requirement "integrations degrade gracefully — fall back to
      asking; never block the estimate". A register that is down costs us a
      question, not an answer.

   2. PERSONAL DATA IS CLASSIFIED BY FIELD NAME AND REFUSED BY DEFAULT. Two
      names may be retrieved and no others: the Companies House PSC name (the
      common-control test needs it) and the HMLR proprietor name where the
      proprietor is a natural person. Every other field carrying a person's name
      is E_UNCLASSIFIED_FIELD and is refused — not dropped quietly, refused, so
      that a new field appearing in a supplier's response surfaces as a failure
      rather than as a silent write. That is N2, and the fail-closed direction is
      the point of it.

      NEITHER OF THE TWO IS RETRIEVED BEFORE A SIGNED ENGAGEMENT. Phase 132c,
      15 September 2026. Condition CA2 in section 15 of the legitimate interests
      assessment: before a signed engagement, checked on the server, the list of
      persons with significant control and the title register are never called.
      Their SOURCES sit in the free tier, so the gate is on the two FIELDS, not
      the source — see `postSignature` below. Nothing refuses and nothing
      throws: before signature the field is simply not consulted.

   3. DERIVATION IS JURISDICTION-AWARE. HMLR price paid exists in England and
      Wales and nowhere else. A Scottish address does not get a wrong purchase
      price; it gets a question. CB_JURIS already knows this and this module
      asks it rather than restating it.

   ONE THING THIS MODULE DOES NOT DECIDE, AND MUST NOT. Whether the register
   calls may run at Q2 at all is a data-protection question, not an engineering
   one — see CB_REGISTRY.precondition below. The switch is off.
   =========================================================================== */
var CB_REGISTRY = (function(){

  /* -------------------------------------------------------------------------
     THE PRECONDITION, AND WHY IT IS OFF.

     The moment we run these calls on an address we are processing information
     about identifiable people — the proprietor at HM Land Registry, persons of
     significant control at Companies House. Under the condensed journey that
     happens at question 2, which is before the engagement letter exists and
     before any account has been created.

     The lawful basis for that processing is the legitimate interests
     assessment, not the engagement letter. The assessment carries a condition
     that a privacy notice be published and reachable at the point of
     collection, and that condition is recorded as unmet. Until it is met, this
     layer must not fire against a live address.

     So the layer is BUILT AND SWITCHED OFF. `enabled` is false, `derive()`
     refuses while it is false, and every question the layer would have retired
     stays asked. Turning it on is one line, and it is not ours to turn.

     This is deliberately the same shape as the ten adviser switches: the
     branch exists, is tested, and defaults to current behaviour.
     ------------------------------------------------------------------------- */
  var precondition = {
    enabled: false,
    requires: "a published privacy notice reachable from the address question, " +
              "because the legitimate-interests basis for these lookups depends on it",
    unmet:   ["privacy notice published and linked at the point of collection"]
  };

  /* -------------------------------------------------------------------------
     THE SOURCES.

     `personal` lists the fields on that source which carry a natural person's
     name. `permitted` lists the ones we are allowed to retrieve. Anything in
     `personal` and not in `permitted` is refused. The two lists are written out
     separately rather than derived from one another so that adding a field to
     the response shape cannot silently add it to the permitted set.

     `postSignature` lists the fields on that source that may be retrieved only
     after a signed engagement. Phase 132c, 15 September 2026, condition CA2 of
     the legitimate interests assessment (section 15). It is a FIELD list and
     not a `gate`, for two reasons. First, the rest of each source is free:
     at the address question `hmlr` is Price Paid (tenure, price, date) and
     `companies_house` is the company search and profile, and gating the whole
     source would stop those facts being pre-filled. Second, the back end reads
     a source's `gate` string as a LICENCE blocker (research.ts, licenceGateFor),
     so a signature value there would tell an operator we lack a licence.
     The signed engagement is the record the back end's assertSignedEngagement
     returns, handed in by the server. The engine never decides it.
     ------------------------------------------------------------------------- */
  var SOURCES = {
    homedata: {
      label:"address lookup",
      gate:null,
      fields:["uprn","address_line","postcode"],
      personal:[],
      permitted:[],
      postSignature:[]
    },
    hmlr: {
      label:"HM Land Registry",
      gate:null,
      fields:["tenure","price_paid","completion_date","proprietor_name"],
      personal:["proprietor_name"],
      permitted:["proprietor_name"],         /* N2 exception 2 */  /* numbered as the Phase 3 policy numbers it, EXCEPTION_2_HMLR_INDIVIDUAL_PROPRIETOR - corrected 14 September 2026, Phase 132 */
      postSignature:["proprietor_name"]      /* the title register - CA2, Phase 132c, 15 September 2026 */
    },
    epc: {
      label:"the EPC register",
      gate:null,
      fields:["floor_area_m2","building_type","construction_age_band",
              "heating_system","hot_water_system","lighting"],
      personal:["assessor_name"],
      permitted:[],
      postSignature:[]
    },
    cqc: {
      label:"the care regulator",
      gate:null,
      fields:["registered","service_type","regulated_activities","bed_count","provider_name"],
      personal:["registered_manager_name","nominated_individual_name"],
      permitted:[],
      postSignature:[]
    },
    companies_house: {
      label:"Companies House",
      gate:null,
      fields:["entity_type","incorporation_date","year_end","accounts_filed","psc_name"],
      personal:["psc_name","director_name","secretary_name"],
      permitted:["psc_name"],                /* N2 exception 1 */  /* numbered as the Phase 3 policy numbers it, EXCEPTION_1_PSC_COMMON_CONTROL - corrected 14 September 2026, Phase 132 */
      postSignature:["psc_name"]             /* the PSC list - CA2, Phase 132c, 15 September 2026 */
    },
    voa: {
      label:"the valuation office",
      gate:"licence",                        /* not held — see the blocker map */
      fields:["rateable_value","property_description"],
      personal:[],
      permitted:[],
      postSignature:[]
    }
  };

  /* -------------------------------------------------------------------------
     THE FIELD MAP — the condensation itself.

     `retires` names what we stop asking. `confirm` is the sentence the user
     sees instead of the question: a user correcting a pre-filled figure gives a
     better answer than one typing it from memory, and it takes a second rather
     than a minute.

     `jurisdictional` marks a field whose availability CB_JURIS decides. Those
     are checked per nation rather than assumed.
     ------------------------------------------------------------------------- */
  /* ---------------------------------------------------------------------------
     RESIDENTIAL-ONLY SOURCES. Added Phase 71, 3 September 2026, and it corrects
     an assumption the whole condensation rested on.

     HM LAND REGISTRY PRICE PAID DATA CONTAINS RESIDENTIAL PROPERTY ONLY. It is
     free, Open Government Licence, no authentication, and it holds every
     residential sale in England and Wales since 1995 — and it EXCLUDES
     COMMERCIAL PROPERTY ENTIRELY, along with transfers at other than market
     value.

     A care home, a dental practice, a GP surgery and a private hospital are all
     commercial. FOUR OF THE FIVE SECTORS ARE NOT IN THIS DATASET. The journey
     documents called purchase price and date "the single biggest one" and mapped
     it to HMLR as a free derivation; for most clients that derivation returns
     nothing at all.

     SUPPORTED LIVING IS THE EXCEPTION and often genuinely is an ordinary
     dwelling bought as an ordinary dwelling, so it keeps the free route.

     WHY THIS MATTERS MORE THAN IT LOOKS. Without this list the engine would
     query Price Paid for a care home, get nothing back, and record it as "the
     register returned nothing for this address" — indistinguishable from a
     source being down. The client is not harmed, because an unknown routes to
     capture. But the logs would show a permanent register outage that is not
     one, and nobody investigates that for six months.

     The paid answer is the HMLR TITLE REGISTER at GBP 7 per title, which does
     cover commercial and carries price paid or value stated for transfers
     registered since April 2000. It fires POST-ENGAGEMENT, on a client who has
     signed — which is the right place for the only paid call in the research
     step.
     --------------------------------------------------------------------------- */
  var RESIDENTIAL_SECTORS = ["supported_living"];

  /* -------------------------------------------------------------------------
     THE LAND REGISTRY'S OWN WORDS, AND WHY THEY SIT HERE — PHASE 146h,
     23 September 2026.

     "Our records show you paid {v} for this property. Is that right?" is a
     sentence about somebody's house, and the records are not ours. They are HM
     Land Registry's Price Paid Data, published under the Open Government
     Licence, and that licence PRESCRIBES the credit and says it must appear
     verbatim. Until this phase derive() handed the sentence out with no
     attribution at all, and nothing drew it — which is the only reason this is
     a correction rather than a breach.

     THE YEAR IS A FIXED 2021 AND IS NOT A PLACEHOLDER. HM Land Registry's own
     guidance writes the line that way whatever year you read it in, and a build
     that "helpfully" substituted the current year would be publishing a credit
     the licence does not prescribe. The line was written without it until
     Phase 146c put it back.

     IT IS COPIED HERE AND CHECKED AGAINST ITS SOURCE, rather than read from it.
     This file is a browser script and the licence register is TypeScript that
     no browser loads, so there is no import to make. What there is instead is a
     test: the back end reads BOTH — this constant through the extracted engine
     package, and LICENCES[HMLR_PPD].attribution_text — and fails if the two
     ever differ by a character. A copy nothing compares is how the year went
     missing the first time.

     ONLY THE TWO PRICE PAID FIELDS CARRY IT. `tenure` is on the same source in
     this map and is NOT given the line, because at the address question tenure
     is answered by the title register and not by Price Paid. A credit on a
     field that did not come from that dataset would be a false statement of
     origin, which is a worse fault than a missing one.
     ------------------------------------------------------------------------- */
  var HMLR_PPD_ATTRIBUTION =
    "Contains HM Land Registry data \u00a9 Crown copyright and database right 2021. " +
    "This data is licensed under the Open Government Licence v3.0.";

  function sourceCoversSector(spec, sector){
    if(!spec.residentialOnly) return true;
    if(!sector) return false;   /* unknown sector never assumes coverage */
    return RESIDENTIAL_SECTORS.indexOf(sector) !== -1;
  }

  var FIELDS = {
    price_paid: {
      source:"hmlr", jurisdictional:"price_paid", residentialOnly:true,
      retires:"when did you buy the property, and for how much",
      attribution:HMLR_PPD_ATTRIBUTION,
      confirm:"Our records show you paid {v} for this property. Is that right?" },

    completion_date: {
      source:"hmlr", jurisdictional:"price_paid", residentialOnly:true,
      retires:"the completion date that starts the two-year period",
      attribution:HMLR_PPD_ATTRIBUTION,
      confirm:"and that the sale completed on {v}?" },

    tenure: {
      source:"hmlr", jurisdictional:"tenure",
      retires:"do you own the freehold or hold a lease",
      confirm:"You hold this property {v}. Is that right?" },

    floor_area_m2: {
      source:"epc", jurisdictional:null,
      retires:"how big is the building",
      confirm:"The building is recorded as {v} m². Is that about right?" },

    construction_age_band: {
      source:"epc", jurisdictional:null,
      retires:"roughly when was the building built",
      confirm:"It was built around {v}. Is that right?" },

    building_type: {
      source:"epc", jurisdictional:null,
      retires:"what kind of building is it",
      confirm:"It is recorded as {v}." },

    service_type: {
      source:"cqc", jurisdictional:null,
      retires:"what type of care do you provide",
      confirm:"You are registered as {v}. Is that right?" },

    bed_count: {
      source:"cqc", jurisdictional:null,
      retires:"how many beds are you registered for",
      confirm:"You are registered for {v} beds. Is that right?" },

    entity_type: {
      source:"companies_house", jurisdictional:null,
      retires:"what kind of business are you",
      confirm:"You trade as {v}. Is that right?" },

    year_end: {
      source:"companies_house", jurisdictional:null,
      retires:"when is your financial year end",
      confirm:"Your year end is {v}." },

    incorporation_date: {
      source:"companies_house", jurisdictional:null,
      retires:"how long has the business been going",
      confirm:"The company was incorporated on {v}." }
  };

  /* -------------------------------------------------------------------------
     THE SECTOR IS DERIVED, NOT CHOSEN.

     This is the derivation nobody had written down, and it is the largest one:
     the regulator's service type tells us which of the five engines to run. A
     client should not be asked to self-classify into "supported living" versus
     "care home" — that distinction is the master gate of an entire module and
     getting it wrong makes every answer after it the wrong answer.

     Unknown routes to asking. It does NOT route to the commonest sector.
     ------------------------------------------------------------------------- */
  function sectorFromServiceType(t){
    if(!t) return { sector:null, derivable:false,
                    why:"no regulator registration was found for this address, so which kind of business this is must be asked" };
    var v = String(t).toLowerCase();
    if(v.indexOf("care home") !== -1 || v.indexOf("nursing home") !== -1)
      return { sector:"care_homes", derivable:true,
               why:"the regulator records this as a registered care home" };
    if(v.indexOf("supported living") !== -1 || v.indexOf("supported housing") !== -1)
      return { sector:"supported_living", derivable:true,
               why:"the regulator records this as a supported living service" };
    if(v.indexOf("dental") !== -1)
      return { sector:"dental", derivable:true,
               why:"the regulator records this as a dental practice" };
    if(v.indexOf("doctor") !== -1 || v.indexOf("gp") !== -1 || v.indexOf("primary care") !== -1)
      return { sector:"gp", derivable:true,
               why:"the regulator records this as a primary care practice" };
    if(v.indexOf("hospital") !== -1 || v.indexOf("clinic") !== -1 || v.indexOf("acute") !== -1)
      return { sector:"private_hospital", derivable:true,
               why:"the regulator records this as an independent hospital or clinic" };
    return { sector:null, derivable:false,
             why:"the regulator's service type does not map to one of the five kinds of business this tool models, so it must be asked" };
  }

  /* -------------------------------------------------------------------------
     N2 — retrieve, assert, write. If the assertion throws, the write never
     happens. Classification is by FIELD NAME. A value that happens to look
     like a name is not what this checks, and a name detector is not an
     implementation of this rule.
     ------------------------------------------------------------------------- */
  function classifyField(sourceId, field, engagement){
    var src = SOURCES[sourceId];
    if(!src) return { ok:false, code:"E_UNKNOWN_SOURCE",
                      why:"'" + sourceId + "' is not a source this layer knows about" };

    /* Personal is tested BEFORE the catalogue. Both branches refuse, so the
       order is not a security question — it is a legibility one. A field we
       have catalogued as carrying a person's name should say so, because
       "not permitted" is a policy answer a developer can escalate, whereas
       "unclassified" is a drift alarm that sends them to the supplier's
       response shape. Returning the second for the first wastes the trip. */
    if(src.personal.indexOf(field) !== -1 && src.permitted.indexOf(field) === -1)
      return { ok:false, code:"E_PERSONAL_FIELD_NOT_PERMITTED",
               why:"'" + field + "' carries a person's name and is not one of the two permitted exceptions" };

    if(src.fields.indexOf(field) === -1)
      return { ok:false, code:"E_UNCLASSIFIED_FIELD",
               why:"'" + field + "' is not a catalogued field on " + src.label +
                   " — a field we have not classified is refused, not waved through" };

    /* CA2 — Phase 132c, 15 September 2026. A permitted name that is also
       post-signature is NOT_PERMITTED_YET until a signed engagement is handed
       in: `engagement` is the record assertSignedEngagement returns on the
       server. Only `signed === true` opens it (N4): an absent record, a
       record saying false, and "not sure" or "yes" typed anywhere all leave it
       shut, and none of them throws. This is a state, not a refusal — the
       field is simply not asked of the register, which is the back end's word
       for a source waiting on a gate. */
    if((src.postSignature || []).indexOf(field) !== -1 && !(engagement && engagement.signed === true))
      return { ok:false, code:"NOT_PERMITTED_YET", postSignature:true,
               why:"'" + field + "' is retrieved from " + src.label + " only after a signed engagement, " +
                   "checked on the server — until then it is not consulted" };

    return { ok:true };
  }

  /* -------------------------------------------------------------------------
     derive() — the whole layer in one call.

     `bundle` is what the connectors returned, shaped { hmlr:{...}, epc:{...} }.
     `opts.nation` feeds the jurisdiction check. Returns, for every field in the
     map, either a derived value with its provenance or an instruction to ask.

     It refuses outright while the precondition is unmet. A refusal is not an
     error state for the journey — every question simply stays asked, which is
     exactly today's behaviour.
     ------------------------------------------------------------------------- */
  function derive(bundle, opts){
    bundle = bundle || {}; opts = opts || {};
    var nation = opts.nation || "england";
    /* Phase 71: the sector decides whether a residential-only source can answer
       at all. Absent, it is treated as unknown and never assumed to be covered. */
    var sector = opts.sector || null;
    var out = { enabled:precondition.enabled, values:{}, provenance:{},
                ask:[], refused:[], gated:[], notCovered:[], why:{} };

    if(!precondition.enabled){
      out.ask = Object.keys(FIELDS);
      out.why.__layer = "register derivation is switched off until " + precondition.requires +
                        "; every question it would have retired stays asked";
      return out;
    }

    Object.keys(FIELDS).forEach(function(f){
      var spec = FIELDS[f], srcId = spec.source, src = SOURCES[srcId];

      if(src.gate){
        out.gated.push(f);
        out.ask.push(f);
        out.why[f] = "we do not hold the licence for " + src.label + ", so this is asked";
        return;
      }

      if(spec.jurisdictional && !(CB_JURIS.sources(nation) || {})[spec.jurisdictional]){
        out.ask.push(f);
        out.why[f] = "this is not published for property in this nation, so it is asked";
        return;
      }

      /* The residential-only check. It must come BEFORE the bundle is read, or
         a commercial property with an accidental match would derive a price
         from a dataset that does not contain commercial property — which would
         be a wrong number rather than a missing one. */
      if(!sourceCoversSector(spec, sector)){
        out.ask.push(f);
        out.notCovered.push(f);
        out.why[f] = sector
          ? ("this source holds residential property only, and a " + sector.replace(/_/g," ") +
             " is commercial — so it is asked, and confirmed later from the title register")
          : "this source holds residential property only and the sector is not yet known, so it is asked";
        return;
      }

      var cls = classifyField(srcId, f);
      if(!cls.ok){ out.refused.push({field:f, code:cls.code, why:cls.why}); out.ask.push(f); return; }

      var raw = bundle[srcId];
      var v = (raw && raw[f] !== undefined && raw[f] !== null && raw[f] !== "") ? raw[f] : null;

      if(v === null){
        out.ask.push(f);
        /* PHASE 71 — the specific temptation this line exists to refuse.
           An absent Companies House match reads like "therefore a sole trader",
           and the journey documents said exactly that: "a sole trader is the
           case where nothing comes back, which is itself the answer". IT IS NOT.
           A business name that does not match is far more often a trading name,
           a slight misspelling, or a group subsidiary filed under a different
           name than it is an unincorporated business. Entity type sets the tax
           rate, the year end, the amendment window and which relief rules apply
           — guessing it makes every answer after it the answer to a different
           question. An unknown routes to capture, never to a guess. */
        out.why[f] = (srcId === "companies_house")
          ? ("nothing matched at " + src.label + " for this business — which is NOT evidence of a sole trader, " +
             "only evidence of no match, so it is asked")
          : ("nothing came back from " + src.label + " for this address, so it is asked");
        return;
      }

      out.values[f] = v;
      /* PHASE 146h: the provenance carries the publisher's prescribed credit where the field has one, so a screen
         that draws the sentence has the words beside it and cannot draw one without the other. `attribution` is
         null, never absent and never "", for a field whose source prescribes none — a reader testing for it gets
         an answer either way. */
      out.provenance[f] = { source:srcId, label:src.label,
                            attribution: spec.attribution || null,
                            confirm:spec.confirm.replace("{v}", String(v)) };
    });

    return out;
  }

  /* How many questions this layer retires, and how many it leaves. Used by the
     front door to say honestly how much was derived rather than claiming a
     figure nobody checked. */
  function retired(d){
    return Object.keys(d.values || {}).map(function(f){ return FIELDS[f].retires; });
  }

  return { precondition:precondition, SOURCES:SOURCES, FIELDS:FIELDS,
           RESIDENTIAL_SECTORS:RESIDENTIAL_SECTORS,
           HMLR_PPD_ATTRIBUTION:HMLR_PPD_ATTRIBUTION,
           sourceCoversSector:sourceCoversSector,
           classifyField:classifyField, derive:derive, retired:retired,
           sectorFromServiceType:sectorFromServiceType };
})();


/* ===========================================================================
   CB_FRONTDOOR — six questions to an indicative range.  PHASE 67.

   Replaces the front of the journey, not the engines behind it. The five sector
   engines keep every question they have; what changes is that the client no
   longer meets 50 of them before seeing a number.

   THE THREE CORRECTIONS. The front door as originally described would have lost
   valid claims in three places. All three are implemented here and none of them
   is silent — each carries the reasoning so it can be overruled on the record
   rather than reverted by accident.

   THE MOST IMPORTANT THING IN THIS MODULE IS WHAT IT DOES NOT DO. Two of the
   three corrections were ALREADY RIGHT in the engine before this phase started:

     · The April 2014 threshold is not a constant here. CB_S187A derives it as
       the regime commencement plus two years, which lands on 1 April 2014 for
       companies and 6 April 2014 for income tax payers — the split a single
       hard-coded date would have flattened.

     · The two-year clock's starting point was never hard-coded. CB_S187A
       derives it, and where an intervening owner cannot be established it
       returns "not derivable" and says in terms that it is not safe to assume
       the client's own completion date.

   So the risk this phase actually carried was not that the corrections were
   missing. It was that a new front door would REIMPLEMENT them and get them
   wrong. Every date test below therefore delegates. There is no second clock.
   =========================================================================== */
var CB_FRONTDOOR = (function(){

  /* -------------------------------------------------------------------------
     CORRECTION 1 — the "has anyone ever claimed" gate.

     As originally described this gate would turn away most of the claims we
     want, for two reasons.

     "Any tax relief" is far too broad. Nearly every trading business has
     claimed something — a repairs deduction, annual investment allowance on
     loose equipment, allowances on a van. A truthful owner reads that question
     and answers yes, and we gate out a qualifying client on a question they
     misread in our favour.

     And the one that matters: a PREVIOUS owner having claimed is normally what
     makes the current owner's claim POSSIBLE, not what kills it. For purchases
     after April 2014 the pooling requirement generally means the seller must
     have brought the fixtures into their own tax figures before the buyer can
     claim at all. A seller who claimed and then signed a joint election is the
     textbook working case. Gating on "someone claimed" rejects precisely the
     transactions that succeed.

     What actually kills a claim is that YOU have already claimed on these same
     fixtures, or that an election fixed their value at or near nil.

     So: gate on the client's own prior claim, and ask about the previous owner
     separately and without gating. "Don't know" is the honest and commonest
     answer and the engine handles it — s.187A is built to.
     ------------------------------------------------------------------------- */
  /* -------------------------------------------------------------------------
     AMENDED 3 SEPTEMBER 2026 (PHASE 71) — THIS QUESTION NO LONGER GATES AT ALL.

     Phase 67 narrowed the gate from "has anyone ever claimed" to "have YOU
     already claimed on these fixtures", which was the right correction and did
     not go far enough. Two reasons it now gates on nothing:

     ONE. Relief may still be available. A prior claim on the fixtures does not
     touch renovation spend, post-acquisition plant, or works the client has
     paid for since. Stopping the flow discards all of it.

     TWO, AND THE ONE THAT DECIDED IT. We do not know what the earlier claim
     was FOR. "A claim" in a client's mouth covers a repairs deduction, annual
     investment allowance on loose equipment, allowances on a van, and a
     genuine fixtures claim. Four different facts, one word, and only the
     fourth would matter. Gating on the word rejects clients on a question they
     misread in our favour.

     WHAT REPLACES IT. A flag to the chartered tax adviser, raised before any
     figure is finalised, plus the offer of a call. The overstatement guard at
     the document stage already routes any prior-claim signal to the CTA — this
     feeds it rather than pre-empting it.

     WHAT IS STILL ARITHMETIC RATHER THAN MARKETING. Where the client has
     themselves already claimed on THESE SAME FIXTURES there is no second claim
     on the same pound. That is not a gate we are choosing; it is one pound
     counted twice. It surfaces downstream as a reasoned negative on the
     FIXTURES ELEMENT ONLY, leaving renovation and later spend intact — which
     is why it is a flag with a scope, and not a stop.
     ------------------------------------------------------------------------- */
  function gateQ1(s){
    s = s || {};

    if(s.own_prior_claim === "yes")
      return { gated:false, code:"OWN_PRIOR_CLAIM",
               flag:"CTA_REVIEW_PRIOR_CLAIM",
               scope:"fixtures_only",
               message:"You have told us a claim has already been made on the fixtures here. That does not stop this assessment — claims are often narrower than people remember, and money spent since is a separate claim on a separate basis. One of our advisers will go through it with you.",
               offerCall:true };

    if(s.own_prior_claim === "not sure")
      return { gated:false, code:"OWN_PRIOR_CLAIM_UNSURE",
               flag:"CTA_REVIEW_PRIOR_CLAIM",
               scope:"fixtures_only",
               message:null, offerCall:true };

    /* The previous owner's claim is NOT a gate either, and never was. It is an
       input, and on the commonest answer — don't know — it is an input the
       engine is designed to carry unresolved rather than guess. */
    return { gated:false, code:null, flag:null, scope:null,
             message:null, offerCall:false };
  }

  /* -------------------------------------------------------------------------
     Q1b — THE CLAIMANT GATE, AND THE ONLY GATE LEFT IN THE FRONT DOOR.
     Added Phase 71, absorbing the old S3 and the old Q6.

     Allowances reduce a tax bill; there has to be one to reduce. That is the
     one thing in this funnel worth stopping for.

     "NOT SURE" NO LONGER TERMINATES — reversed on 3 September 2026. The
     previous specification routed it to the reasoned negative alongside "no"
     and "charity". A practice manager or an office administrator who does not
     know their company's tax position is the ORDINARY case, not the suspicious
     one, and terminating on it destroyed good leads at the third question.

     It now continues, and the figure it produces carries the condition on its
     face rather than asserting it. That keeps an unknown out of the favourable
     branch — the figure is conditional, not claimed — without pretending we
     know something we do not.
     ------------------------------------------------------------------------- */
  function gateQ1b(s){
    s = s || {};
    var v = s.is_uk_taxpayer;

    if(v === "no" || v === "charity")
      return { gated:true, code:"NO_TAX_TO_RELIEVE",
               message:"Capital allowances reduce a bill for UK income tax or corporation tax. On what you have told us there is no such bill to reduce, so there is likely little or no claim here.",
               offerCall:true, condition:null, askProfit:false };

    if(v === "yes")
      return { gated:false, code:null, message:null, offerCall:false,
               condition:null, askProfit:true };

    /* undefined, or the explicit "not sure" */
    return { gated:false, code:"TAX_STATUS_UNKNOWN",
             flag:"CONFIRM_TAX_STATUS_ON_CALL",
             message:null, offerCall:false,
             condition:"This assumes the business pays UK corporation tax or income tax. If it does not, there is no claim to make.",
             askProfit:false };
  }

  /* -------------------------------------------------------------------------
     Q1c — WHAT PROMPTED THIS. Added Phase 71.

     Selects the statutory machinery: apportionment for a purchase, invoice
     analysis for works. It also becomes the DEFAULT trigger for every property
     the client adds, which is what keeps a multi-property funnel from growing
     a question — see propertyDefaults().
     ------------------------------------------------------------------------- */
  /* PHASE 159b (E11): an extension is its own answer — new space, on the new-build band. */
  var TRIGGERS = ["purchase", "new_build", "refurb", "extension", "fit_out"];

  function methodFor(trigger){
    return (trigger === "purchase") ? "s562_apportionment" : "invoice_analysis";
  }

  /* The spend pair a property asks for depends on ITS OWN trigger, not on the
     answer given at Q1c — a client who bought one property and built another
     has two methods and must be asked correctly on each. */
  function spendFieldsFor(trigger){
    switch(trigger){
      case "purchase":  return { amount:"purchase_price", date:"completion_date",
                                 label:"Purchase price", dateLabel:"Completion date" };
      case "new_build": return { amount:"build_cost", date:"completion_date",
                                 label:"Build cost", dateLabel:"Completed" };
      case "refurb":    return { amount:"works_cost", date:"works_year",
                                 label:"Cost of works", dateLabel:"When" };
      case "extension": return { amount:"works_cost", date:"completion_date",
                                 label:"Cost of the extension", dateLabel:"Completed" };
      case "fit_out":   return { amount:"fitout_cost", date:"works_year",
                                 label:"Fit-out cost", dateLabel:"When",
                                 extra:"lease_start_year" };
      default:          return null;
    }
  }

  /* -------------------------------------------------------------------------
     THE MULTI-PROPERTY RULE, AND WHY IT COSTS NO QUESTIONS.

     Drop-off happens in the FIRST property block, not inside the repeater. A
     client who has clicked "add another property" has already opted into more
     typing; they are not the person the condensation is protecting.

     So property 1 renders NEITHER the trigger control NOR the entity control
     and inherits both silently. Properties 2+ render both PRE-ANSWERED — one
     tap to change, zero taps to accept.

     THE ENTITY NAME IS DELIBERATELY NEVER ASKED. The figure needs the entity
     TYPE, which sets the tax rate. The NAME only matters for the common-control
     test, which is post-engagement work, so the adviser resolves it on the call
     rather than the funnel carrying a field for it.
     ------------------------------------------------------------------------- */
  function propertyDefaults(index, s){
    s = s || {};
    var first = (index === 0);
    return {
      trigger:      s.trigger_default || null,
      entity_type:  first ? null : (s.entity_type_default || null),
      renderTrigger: !first,      /* property 1 inherits silently */
      renderEntity:  !first,      /* property 1 is asked outright */
      entityPrompt:  first ? null : "Held by the same entity?",
      entityDefault: first ? null : "yes"
    };
  }

  /* -------------------------------------------------------------------------
     Q3 — THE WORKS HEADING, AND THE DOUBLE-COUNT IT PREVENTS.

     Where a property's trigger was a refurbishment or a fit-out, Q2 has ALREADY
     captured that spend. Asking "any work done?" against that property invites
     the client to enter the same money a second time, and the figure inflates
     by exactly the amount they were most sure about.
     ------------------------------------------------------------------------- */
  function worksHeadingFor(trigger){
    if(trigger === "refurb" || trigger === "fit_out" || trigger === "extension")
      return { heading:"Any further work since?",
               sub:(trigger === "refurb"
                    ? "You have already told us about the refurbishment above — this is anything on top of it."
                    : trigger === "extension"
                    ? "You have already told us about the extension above — this is anything on top of it."
                    : "You have already told us about the fit-out above — this is anything on top of it."),
               alreadyCaptured:true };
    return { heading:"Any work done to this property?", sub:null, alreadyCaptured:false };
  }

  /* -------------------------------------------------------------------------
     THE COMBINED FIGURE, AND THE HONESTY PROBLEM IN IT.

     Each property's figure is an UPPER BOUND. Adding upper bounds gives the sum
     of maxima — a total that gets LESS achievable with every property added,
     because it is the outcome in which every property simultaneously lands at
     the top of its own band. Three properties at "up to 500,000" produces "up
     to 1.5m", a number essentially nobody receives.

     This function therefore returns the breakdown ALONGSIDE the total and marks
     the total's reliability, so a caller cannot render the headline without
     having been handed the thing that qualifies it.
     ------------------------------------------------------------------------- */
  function combineCeilings(perProperty){
    perProperty = perProperty || [];
    var live = perProperty.filter(function(p){ return p && !p.terminal && typeof p.ceiling === "number"; });
    var terminal = perProperty.filter(function(p){ return p && p.terminal; });

    /* AMENDED PHASE 72. A property that is neither terminal nor numeric — the
       client left the spend blank, or answered "I don't know" — previously fell
       through both filters and VANISHED FROM THE PAGE ENTIRELY. It was not in
       the total, which was right, and it was not named anywhere, which was not:
       the client would have entered three addresses and seen two, with nothing
       saying why. An unknown routes to capture, and capture means the client is
       actually asked. */
    var unpriced = perProperty.filter(function(p){
      return p && !p.terminal && typeof p.ceiling !== "number";
    });

    return {
      total: live.reduce(function(a,p){ return a + p.ceiling; }, 0),
      breakdown: live,               /* MUST be rendered with the total */
      terminalProperties: terminal,  /* named on their own line, never suppressed */
      unpricedProperties: unpriced,  /* likewise — silence here loses a property */
      /* Every property given must appear somewhere on the screen. */
      accountedFor: live.length + terminal.length + unpriced.length,
      count: live.length,
      /* The more properties, the weaker the headline. Past a handful, the
         combined RANGE is the more defensible display and this says so. */
      headlineReliability: live.length <= 1 ? "single"
                         : live.length <= 3 ? "weakening"
                         : "prefer_range",
      breakdownRequired: true
    };
  }

  /* -------------------------------------------------------------------------
     CORRECTION 2 — the threshold is April 2014, and it is not one date.

     Delegated in full. Nothing here knows what the date is, which is the point:
     a constant in this module could drift away from the engine's, and the
     client-facing half is exactly where nobody would notice.
     ------------------------------------------------------------------------- */
  function poolingTest(s){
    s = s || {};
    var inForce = CB_S187A.poolingRequirementInForce(s);
    var commencement = CB_S187A.commencementDate(s);
    return {
      inForce: inForce,
      thresholdISO: new Date(Date.UTC(commencement.getUTCFullYear() + 2, commencement.getUTCMonth(), commencement.getUTCDate())).toISOString().slice(0,10),   // PHASE 159d: the first day the requirement applies - the day after the two years end
      why: inForce
        ? "the property changed hands after the fixtures pooling rules came in, so what the seller did with the fixtures matters to what you can claim"
        : "the seller's ownership ended early enough that the pooling requirement does not apply to this purchase"
    };
  }

  /* -------------------------------------------------------------------------
     CORRECTION 3 — a closed window is not a nil.

     Missing the two-year window closes the ELECTION route. It does not close
     the claim. An application to the tribunal may still be open, and where the
     owner in between was never able to claim, two written statements satisfy
     the requirement with no time limit at all.

     Telling a client "you are out of time" while a route is still open is the
     most expensive error this engine could make, and it is exactly the error
     the gate as originally drafted would have produced.

     This function never returns a bare nil. Where the window has closed it
     returns the routes that remain, and where nothing can be established it
     says so rather than resolving against the client.
     ------------------------------------------------------------------------- */
  function windowOutcome(s){
    s = s || {};
    var w = CB_S187A.fvrWindow(s);
    var routes = [];

    if(w.open === true){
      routes.push("a joint election with the seller, which is the quickest route while the period is open");
      routes.push("an application to the tribunal to fix the value, if the seller will not agree");
    } else if(w.open === false){
      /* Closed. The election route has gone; these have not necessarily. */
      routes.push("an application to the tribunal, if one was lodged inside the period and is still undetermined");
      routes.push("two written statements, where the owner in between was never able to claim — a route with no time limit at all");
    } else {
      routes.push("we cannot yet fix when the period started, so no route is ruled out");
    }

    /* Renovation spend is unaffected by any of this and stands on its own.
       Saying so here is what stops a closed window reading as a nil. */
    routes.push("any renovation or fit-out spend of your own, which is a separate claim and is not affected by this at all");

    return {
      open: w.open,
      deadline: w.deadline || null,
      basis: w.basis,
      why: w.why,
      routes: routes,
      nil: false,          /* structural: this function has no nil branch */
      needsSpecialist: (w.open === false || w.open === null)
    };
  }

  /* -------------------------------------------------------------------------
     THE SIX QUESTIONS.

     `derived` names what a register would have answered had the layer been on.
     While CB_REGISTRY.precondition.enabled is false every one of these is asked
     exactly as it is today — the condensation is built, wired and switched off
     with the layer it depends on.
     ------------------------------------------------------------------------- */
  var QUESTIONS = [

    { id:"F1", type:"choice",
      ask:"Have you already made a capital allowances claim on the fixtures in this building — the plant, wiring, heating and similar?",
      help:"We mean the fixed things in the fabric of the building. Not equipment you bought and could take with you. Not ordinary repairs either. Those are different claims, and having made them does not affect this one.",
      options:["yes","no","not sure"],
      gates:true, derived:null,
      onSet:function(s,v){ s.own_prior_claim = v; } },

    { id:"F1b", type:"choice",
      ask:"Do you know whether a previous owner ever claimed on them?",
      help:"Most people don't, and that is fine — it does not stop a claim. Often it is the opposite. For purchases since April 2014, a seller who claimed is usually what makes your own claim possible.",
      options:["yes","no","don't know"],
      gates:false, derived:null,
      onSet:function(s,v){
        s.previous_owner_claimed = v;
        /* Feed the engine's own vocabulary rather than a parallel one.
           PHASE 154a1 (line 13): "no" is a seller who did not CLAIM, which is not a
           seller who could not - a tax-paying seller who never claimed is the one
           the pooling requirement takes to nil (R-B1). So "no" records the claim
           history only and leaves entitlement to its own question; it used to set
           prior_owner_entitled "no", the best case, which inverted that rule. */
        if(v === "yes") s.prior_owner_entitled = "yes";
        else if(v === "no") s.prior_owner_claimed = "no";
        /* "don't know" deliberately sets nothing — unresolved, not guessed. */
      } },

    { id:"F2", type:"contact",
      ask:"Your name, your business, and the address of the property.",
      help:"You can add more than one property. Each address is its own claim and its own set of lookups; one engagement covers all of them.",
      gates:false, derived:null,
      triggersDerivation:true,
      onSet:function(s,v){
        v = v || {};
        s.contact = { name:v.name||null, business:v.business||null,
                      email:v.email||null, phone:v.phone||null };
        s.addresses = v.addresses || (v.address ? [v.address] : []);
      } },

    { id:"F3", type:"choice",
      ask:"Have any renovations been done?",
      options:["yes","no"],
      gates:false, derived:null,
      onSet:function(s,v){ s.renovations = v; } },

    { id:"F3a", type:"choice",
      ask:"What kind of work was it?",
      options:["full renovation","cosmetic renovation","extension or expansion","other"],
      showIf:function(s){ return s && s.renovations === "yes"; },
      gates:false, derived:null,
      onSet:function(s,v){
        s.renovation_type = v;
        /* Worth saying rather than showing a nil: cosmetic work is usually a
           repair, which is immediately deductible and often BETTER for the
           client than a capital allowance — but it is not this claim. */
        s.renovation_is_probably_repair = (v === "cosmetic renovation");
      } },

    { id:"F3b", type:"currency",
      ask:"Roughly how much was spent?",
      showIf:function(s){ return s && s.renovations === "yes"; },
      gates:false, derived:null,
      onSet:function(s,v){ s.renovation_spend = (typeof v === "number" && v > 0) ? v : null; } },

    /* The addition that changes the answer rather than refining it. Renovation
       spend has its own clock, and spend before the client owned the building
       belongs to somebody else's claim. A year is enough at this stage. */
    { id:"F3c", type:"year",
      ask:"Roughly when was that work done?",
      help:"A year is enough. It matters because work done before you owned the building is not your claim to make.",
      showIf:function(s){ return s && s.renovations === "yes"; },
      gates:false, derived:null,
      onSet:function(s,v){ s.renovation_year = v || null; } },

    { id:"F4", type:"confirm",
      ask:"You bought this property on {completion_date} for {price_paid}. Is that right?",
      askFallback:"When did you buy the property, and what did you pay for it?",
      gates:false,
      derived:["completion_date","price_paid"],
      onSet:function(s,v){
        v = v || {};
        if(v.completion_date) s.acquisition_date = v.completion_date;
        if(typeof v.price_paid === "number") s.purchase_price = v.price_paid;
      } },

    { id:"F5", type:"confirm",
      ask:"You trade as {entity_type}. Is that right?",
      askFallback:"What kind of business is this — limited company, LLP, partnership or sole trader?",
      gates:false,
      derived:["entity_type","year_end"],
      onSet:function(s,v){
        v = (v && v.entity_type) ? v.entity_type : v;
        s.entity_type = v || null;
        /* This one question sets the tax rate, the year end, the amendment
           window and which reliefs apply — and Companies House hands us all
           four in the same call. A sole trader is the case where nothing comes
           back, which is itself the answer. */
        s.claimant_type = (v === "limited company") ? "company" : "individual";
      } },

    { id:"F6", type:"choice",
      ask:"How is the business doing this year?",
      help:"Only this year — we already have the last filed position. A loss-making business may be due a cash repayment rather than a smaller future bill, and that is a materially different conversation.",
      options:["profitable","loss-making","roughly break-even"],
      gates:false, derived:null,
      onSet:function(s,v){ s.current_year_position = v; } }
  ];

  /* Which of the six are answered by confirmation rather than by asking, given
     what the derivation layer actually returned. Honest by construction: with
     the layer off, this returns nothing derived and everything asked. */
  function shape(d){
    d = d || { values:{} };
    var confirmed = [], asked = [];
    QUESTIONS.forEach(function(q){
      if(!q.derived){ asked.push(q.id); return; }
      var got = q.derived.every(function(f){ return d.values && d.values[f] !== undefined; });
      (got ? confirmed : asked).push(q.id);
    });
    return { confirmed:confirmed, asked:asked, total:QUESTIONS.length };
  }

  /* AMENDED PHASE 71. Q1 no longer stops the flow; Q1b can. And the assessment
     is now per property, so readiness is per property too — a client with three
     addresses and one missing sector is not "not ready", they are ready on two
     and short of one answer on the third. Collapsing that into a single boolean
     is how a repeater ends up blocking on a property the client already
     abandoned. */
  function readyForRange(s){
    s = s || {};

    var g = gateQ1b(s);
    if(g.gated) return { ready:false, why:"no UK tax bill to relieve", code:g.code, properties:[] };

    var props = s.properties || [];
    if(!props.length)
      return { ready:false, why:"no property has been given yet", code:null, properties:[] };

    var perProperty = props.map(function(p, i){
      p = p || {};
      var need = ["address", "sector", "entity_type", "trigger"];
      var fields = spendFieldsFor(p.trigger);
      if(fields){
        /* An explicit "I don't know" IS an answer and satisfies the field. A
           null is not. That distinction is the whole of N4 in one line. */
        need = need.concat([fields.amount, fields.date]);
      }
      var missing = need.filter(function(k){ return p[k] === undefined || p[k] === null; });
      return { index:i, address:p.address || null,
               ready:missing.length === 0, missing:missing };
    });

    var notReady = perProperty.filter(function(p){ return !p.ready; });

    return {
      ready: notReady.length === 0,
      why: notReady.length ? "one or more properties are incomplete" : null,
      code: null,
      condition: g.condition,          /* the tax-status caveat, where it applies */
      properties: perProperty
    };
  }

  return { QUESTIONS:QUESTIONS, gateQ1:gateQ1, gateQ1b:gateQ1b,
           TRIGGERS:TRIGGERS, methodFor:methodFor, spendFieldsFor:spendFieldsFor,
           propertyDefaults:propertyDefaults, worksHeadingFor:worksHeadingFor,
           combineCeilings:combineCeilings,
           poolingTest:poolingTest,
           windowOutcome:windowOutcome, shape:shape, readyForRange:readyForRange };
})();


/* ===========================================================================
   CB_FEE — the fee display.  PHASE 67, basis fixed PHASE 74, rate set to a
   flat 3% PHASE 132e.

   Q55 ANSWERED 3 SEPTEMBER 2026. Lakhbir Dhillon (Head of Business Development): "The 5% is
   on the allowance." The fee is a percentage of the ALLOWANCES IDENTIFIED, not
   of the tax saved. That BASIS stands.

   THE RATE, DECIDED 15 SEPTEMBER 2026 AND BUILT 16 SEPTEMBER 2026 (PHASE 132e).
   Lakhbir Dhillon, in the answer box under "Is our fee now a flat 3% of the
   allowances identified - with no minimum and no bands?": "yes, flat fee of 3%
   of the allowances for 1 or more properties", and "A further multi-site
   discount can be applied depending on site/opportunities". So: 3% of the
   allowances identified, on every job and any number of properties, with NO
   minimum fee and NO bands. It replaces the 5% built in Phase 74.

   On a £500,000 allowance at 25% tax the two readings are now £15,000
   (allowances basis — OURS) and £3,750 (tax-saved basis — REJECTED), still a
   fourfold difference for the same job, because the ratio is 1/tax rate and
   does not depend on the fee rate. Corroborated by the Eureka competitor
   invoice (07-reference-and-benchmarks/eureka-competitor-report,
   invoice 8134/24): "Fee 4% of Capital Allowances
   Identified" — an allowances-basis fee is standard market practice.

   THE GUARD BELOW IS NOT A BASIS-UNKNOWN GUARD ANY MORE — that question is
   closed and is not to be reopened here. It is now a DATA-READINESS guard:
   render must still refuse if the allowances-identified figure for THIS case
   has not actually been computed. A fee shown against a case with no
   allowances figure yet is exactly the failure this module was built in
   Phase 67 to prevent, just with a different missing input. Do not delete or
   weaken this refusal path — change what it is computed FROM, not whether it
   checks.

   IMPORTANT — CONSUMER-PROTECTION POINT (see CB_FEE.DISCLOSURE below):
   because allowances are usually claimed gradually (writing-down allowances
   at the rate in force for each period - Rulebook I - over up to a decade) while the fee falls due at once, the fee
   can EXCEED the cash the client actually realises in tax saving in any one
   year. This is not capped. Every place this module's output reaches a
   client-facing screen or document MUST also surface DISCLOSURE, legibly, not
   as small print. See monday item 12966924106 for the (separate, larger,
   NOT done here) modelling of that gap. */
var CB_FEE = (function(){

  /* 5% of allowances identified. The basis is Q55 (3 Sep 2026); the rate is
     Lakhbir's decision of 14 Dec 2026 (it was 3% from Phase 132e). Flat:
     no bands, no minimum fee, the same rate for one property or many. */
  var RATE = 0.05;

  /* THE MULTI-SITE DISCOUNT — DISCRETIONARY, AND NOT A NUMBER.
     Decided: "A further multi-site discount can be applied depending on
     site/opportunities". It replaces the old 5% / 10% / 15% multi-site table,
     which is gone: there are NO fixed tiers.
     NOT decided, and asked under the same question: the largest discount that
     may be given, and who approves it. Both are NAMED NULLS below and must stay
     null until Lakhbir answers. Nothing in this module reads them, and the
     quoted fee is NEVER reduced by this object automatically — a discount is
     something a person agrees with a client in writing, case by case, after
     the 5% fee has been quoted. */
  var MULTI_SITE_DISCOUNT = {
    discretionary: true,
    fixed_tiers: null,
    largest_discount: null,
    approved_by: null,
    asked: "the largest discount and who approves it",
    applied_automatically: false
  };

  function readings(allowances, taxRate){
    if(typeof allowances !== "number" || allowances <= 0) return null;
    var rate = (typeof taxRate === "number" && taxRate > 0) ? taxRate : null;
    return {
      of_allowances: allowances * RATE,   /* the basis we charge on */
      of_tax_saved: (rate === null) ? null : allowances * rate * RATE
                    /* kept only for internal comparison / the disclosure below —
                       never the amount rendered */
    };
  }

  var DISCLOSURE = "Our fee is 5% of the capital allowances identified, not 5% "+
    "of the tax you save. Allowances are usually claimed gradually — as writing-down "+
    "allowances on a reducing balance, at the rate in force for each period — over as long as a decade, "+
    "while our fee falls due at once. That means the tax you actually save in "+
    "any one year can be, and often is, less than the fee. The fee is not "+
    "capped by, and may exceed, what you save in tax in a given year.";

  /* PHASE 77 — the third argument, and what it must NOT do.
     Board item 12966924106.

     `ctx` carries whatever the caller knows about how the allowances will
     actually relieve: the pool split, the chargeable period start, the entity
     type, any first-year entitlement the engine has established, and the
     client's profits. All of it is optional. Where it is absent CB_BENEFIT
     bounds the answer rather than guessing it, so the comparison below is
     returned on EVERY call — including the refusal path, where the fee itself
     is null.

     WHAT DID NOT CHANGE, AND IS ASSERTED NOT TO HAVE:
       - the rate. 5% when this was written (Q55, Phase 74); 3% from Phase
         132e and 5% again from 14 Dec 2026, each Lakhbir's decision and not
         a change made by this argument.
       - the basis. Still on allowances identified, and not reopened here.
       - DISCLOSURE. Not reworded, not softened, not conditioned on the
         comparison. It is a legal-facing sentence and it applies to every
         client whether or not this one trips the arithmetic.
       - the rendered amount, while both CB_FEEGUARD switches are off — which
         is how they ship. */
  function display(allowances, taxRate, ctx){
    var r = readings(allowances, taxRate);
    var fee = r ? r.of_allowances : null;

    /* Computed unconditionally. A figure that exists is a figure someone can
       act on; a figure that does not exist forecloses the decision. */
    var comparison = CB_BENEFIT.compare(fee, CB_BENEFIT.assess({
      allowances:   allowances,
      main:         ctx && ctx.main,
      special:      ctx && ctx.special,
      tax_rate:     taxRate,
      period_start: ctx && ctx.period_start,
      is_company:   ctx && ctx.is_company,
      years:        ctx && ctx.years,
      first_year:   ctx && ctx.first_year,
      profits:      ctx && ctx.profits
    }));

    /* PHASE 153b, 4 October 2026 - Word question 59 (the director's: "Once we
       charge VAT, should the fee comparison include VAT for clients who cannot
       reclaim it?") and question 226. The no-claim test's VAT rule (Phase
       151b, below) carried into this comparison, behind its own switch,
       CB_FEEGUARD.fee_comparison_counts_vat, and DORMANT WHILE WE ARE NOT
       VAT-REGISTERED: until we are, the comparison is returned exactly as it
       was, whichever way the switch sits. The client's VAT position on our fee
       is the caller's ctx.client_vat where it gives one, otherwise what the
       session's works-VAT answer can tell us (clientVatFromWorks, below). */
    var clientVat = (ctx && ctx.client_vat) || (ctx && ctx.session ? clientVatFromWorks(ctx.session) : null);
    comparison = withFeeVat(comparison, fee, ctx, taxRate, allowances, clientVat);

    if(!r){
      /* PHASE 113d. The gate is assessed here too, and it comes back
         UNDETERMINED naming expected_fee — which is N4 exactly: a case whose
         allowances have not been computed has no fee to test, and a gate that
         "passed" it would be relieving on an unknown. */
      return { render:false, amount:null,
               reason:"the allowances identified for this case have not been computed yet. Nothing is quoted until they are.",
               readings:null, disclosure:DISCLOSURE,
               comparison:comparison, warning:null,
               capped:false, uncapped_amount:null,
               gate:CB_GATE.assess({ fee:null, sector:ctx && ctx.sector }),
               recommendation_threshold:recommendationThreshold(null, comparison, false, clientVat) };
    }

    /* Switch (a). Caps ONLY where the benefit model is determined: capping
       against a bounded range would be choosing a number out of that range on
       the client's behalf, in whichever direction suited us. */
    var amount = r.of_allowances, capped = false, uncapped = null;
    if(CB_FEEGUARD.fee_cap_at_year_one_benefit && comparison.computed &&
       comparison.determined && comparison.fee_exceeds_year_one_benefit === true){
      uncapped = amount;
      amount = comparison.year_one_benefit;
      /* Phase 153b: where VAT on our fee is counted (the client cannot reclaim
         it), the cap is the fee whose VAT-inclusive cost is the year-one
         benefit, so the client is not capped at a figure plus VAT. */
      if(comparison.fee_vat && comparison.fee_vat.treatment === "COUNTED_CLIENT_CANNOT_RECLAIM" && comparison.fee_vat.vat_rate)
        amount = Math.round(comparison.year_one_benefit / (1 + comparison.fee_vat.vat_rate) * 100) / 100;
      capped = true;
    }

    /* Switch (b). Adds a sentence. Touches the amount by nothing. */
    var warn = CB_FEEGUARD.fee_warn_when_exceeds_benefit
                 ? CB_BENEFIT.warning(comparison) : null;

    /* PHASE 113d — THE ENGAGEMENT GATE. Assessed on `amount` rather than on
       r.of_allowances, because the gate tests the fee that would ACTUALLY go
       out: if switch (a) above ever caps the fee, the capped figure is what
       the client would be quoted and therefore what has to clear the line.
       With switch (a) off, as shipped, the two are the same number.

       COMPUTED UNCONDITIONALLY, ACTED ON ONLY WHEN SWITCHED ON. Same rule as
       the benefit comparison above it: a figure that exists is a figure
       someone can act on the day the decision lands. */
    var gate = CB_GATE.assess({ fee:amount, sector:ctx && ctx.sector });

    /* PHASE 132e — THE NO-CLAIM THRESHOLD. Assessed on `amount`, the fee that
       would actually be quoted, for the gate's reason above. It adds a report
       and changes nothing else: not the amount, not render, not the reason.
       PHASE 151b (question 61): ctx.client_vat, the client's VAT position on
       our fee ("can_reclaim" / "cannot_reclaim"; anything else is not known),
       is handed on so the test can count VAT where it must. It is data the
       caller passes, not a question on the screen; see NO_CLAIM_VAT below. */
    var threshold = recommendationThreshold(amount, comparison, gate.withholds_quote, clientVat);

    if(gate.withholds_quote){
      /* The one behavioural change the switch buys. No figure is rendered;
         the readings are still returned because they are internal and the
         operator pricing the job by hand needs them. */
      return { render:false, amount:null, reason:CB_GATE.COME_BACK,
               readings:r, disclosure:DISCLOSURE, comparison:comparison,
               warning:warn, capped:capped, uncapped_amount:uncapped,
               gate:gate, recommendation_threshold:threshold };
    }

    return { render:true, amount:amount, reason:null, readings:r,
             disclosure:DISCLOSURE, comparison:comparison,
             warning:warn, capped:capped, uncapped_amount:uncapped,
             gate:gate, recommendation_threshold:threshold };
  }

  /* ---------------------------------------------------------------------------
     THE NO-CLAIM THRESHOLD — "below the recommendation threshold".  PHASE 132e.

     DECIDED. Lakhbir Dhillon, in the answer box under "Below what size of claim
     do we advise a client not to claim at all?", read 15 September 2026, built
     16 September 2026: the threshold is about the CLIENT'S benefit only; it is
     £1,000 of tax relief to the client after our fee; and the client still
     chooses, with the figures in front of them.

     WHICH RELIEF FIGURE, AND WHY. "Tax relief after our fee" is read as the
     engine's CUMULATIVE tax relief over its modelling horizon
     (CB_BENEFIT's cumulative_benefit, five years) minus the fee. Year-one
     relief was rejected because a claim relieves over many years and a
     year-one test would tell almost every client on writing-down allowances
     not to claim, which is the fee-versus-benefit timing point and not a
     question of size. Lifetime relief (allowances x rate) was rejected
     because the engine does not model it year by year and it ignores the
     profits constraint. The five-year figure is the largest figure the engine
     actually determines. THIS READING IS FOR THE TAX ADVISER TO CONFIRM.

     THREE THINGS IT NEVER DOES. It refuses no work, withholds no quote and
     moves no figure: render, amount and reason are decided above it, exactly
     as before. It is advice with the figures shown, and the choice stays the
     client's.

     UNKNOWN IS NOT A BRANCH (N4). It fires ONLY where the benefit model is
     DETERMINED: one scenario, a relief figure that is a number, and a fee that
     is a number. A tax rate answered "not sure" and a tax rate never given
     both leave the benefit unmodelled and come back UNDETERMINED by the same
     line of code; a pool split that is not known leaves a RANGE, which is also
     UNDETERMINED. An unknown relief is never read as nil relief, so an unknown
     never tells a client not to claim.

     THE WORDING IS AWAITING THE TAX ADVISER'S REVIEW, and says so in its own
     metadata (awaiting_tax_adviser_review). No report carrying it issues
     before that review.
     --------------------------------------------------------------------------- */
  var NO_CLAIM_THRESHOLD = {
    relief_after_fee_below: 1000,
    relief_basis: "cumulative_benefit",
    decided_by: "Lakhbir Dhillon",
    decision_read: "2026-09-15",
    built: "2026-09-16",
    awaiting_tax_adviser_review: true
  };

  /* ---------------------------------------------------------------------------
     VAT IN THE NO-CLAIM TEST.  PHASE 151b, 25 September 2026.  Word question 61.

     DECIDED. Lakhbir Dhillon, question 61 "For the £1,000 no-claim test, do we
     count five years of relief, and include VAT?", closed 24 September 2026:
     "The relief is calculated over the 5 years – and must include VAT". Closed
     as: measure the relief over five years, and include VAT where the client
     cannot reclaim it. The tax adviser reviews the wording.

     FIVE YEARS WAS ALREADY THE MEASURE AND IS NOT TOUCHED HERE. Phase 132e read
     "tax relief after our fee" as CB_BENEFIT's cumulative_benefit, whose
     horizon is CB_BENEFIT.HORIZON = 5 (above, "THE NO-CLAIM THRESHOLD"). The
     answer to question 61 confirms that reading; nothing below changes it.

     WHAT VAT IS COUNTED, AND ONLY THEN. VAT is on OUR FEE, and it exists only
     once WE are VAT-registered. So the fee counted in the no-claim test is:
       - we are NOT registered (today): the fee. There is no VAT to count, and
         the client's own VAT position does not matter. The test behaves
         exactly as it did before this phase, byte for byte.
       - we ARE registered and the client CANNOT reclaim VAT: the fee plus VAT
         at vat_rate, to the penny. That VAT is a real cost to the client, so
         it comes off their relief with the fee.
       - we ARE registered and the client CAN reclaim VAT: the fee alone. VAT
         the client gets back is not a cost to them.
       - we ARE registered and the client's VAT position is NOT KNOWN: no
         figure. The test comes back UNDETERMINED with a plain reason, exactly
         as an unknown tax rate or pool split does above.

     UNKNOWN IS NOT A BRANCH (N4), AGAIN. The client's VAT position reaches this
     module as `ctx.client_vat` and only two values are known: "can_reclaim" and
     "cannot_reclaim". "not sure", an absent key, null, "" and anything else
     (a partial-exemption "mixed" included — how much of our VAT such a client
     recovers is itself not known) all take ONE line of code to "not_known", so
     they give identical reports. Not known is never read as "can reclaim" (that
     would count no VAT and make the relief look bigger) and never read as
     "cannot reclaim" (that would count VAT the client may get back and could
     tell them not to claim on a guess). Nor is a registered flag with no usable
     rate read as a rate of nil: that too is UNDETERMINED.

     THE CLIENT'S VAT POSITION IS DATA THE CALLER PASSES, NOT A NEW QUESTION.
     The five flows already ask whether VAT on the SPENDING can be reclaimed
     (care homes Q18, dental D18, supported living S18, GP G19). That is a
     question about the client's capital spend, and whether its answer can
     stand for VAT on OUR FEE is a tax reading this phase does not make: it is
     not wired, and it is for the tax adviser. Until it is, `ctx.client_vat`
     is passed by whoever calls CB_FEE.display, and a caller that passes
     nothing gets "not known" - which, while we are not registered, changes
     nothing at all.

     THE RATE IS DATA. 20% is the UK standard rate of VAT (GOV.UK, "VAT rates").
     The back end keeps its own dated VAT_RATE finance setting for invoices; on
     the day we register, the two are set together.

     THE SENTENCES BELOW THAT MENTION VAT ARE NEW CLIENT-FACING WORDING AND ARE
     AWAITING THE TAX ADVISER'S REVIEW, as NO_CLAIM_THRESHOLD's are, and say so
     in their own metadata (awaiting_tax_adviser_review). While we are not
     registered none of them can be printed.
     --------------------------------------------------------------------------- */
  var NO_CLAIM_VAT = {
    we_are_vat_registered: false,      /* the back end's VAT_NOTE: "Cap Rebate is not VAT registered" */
    vat_rate: 0.20,                    /* UK standard rate, GOV.UK "VAT rates" */
    client_positions: ["can_reclaim", "cannot_reclaim"],   /* anything else is not known */
    counted_when: "we are VAT-registered and the client cannot reclaim VAT",
    decided_by: "Lakhbir Dhillon",
    question: 61,
    decision_read: "2026-09-24",
    built: "2026-09-25",
    awaiting_tax_adviser_review: true
  };

  /* The VAT the no-claim test counts on `fee`, and why. One line decides the
     client's position; every value that is not one of the two known ones is
     "not_known", so "not sure" and absent cannot come apart. */
  function vatInNoClaim(fee, clientVat){
    var cfg = NO_CLAIM_VAT;
    var position = (clientVat === "can_reclaim" || clientVat === "cannot_reclaim") ? clientVat : "not_known";
    var feeKnown = typeof fee === "number" && isFinite(fee);
    var registered = cfg.we_are_vat_registered === true;
    var rateKnown = typeof cfg.vat_rate === "number" && isFinite(cfg.vat_rate) && cfg.vat_rate > 0;
    var out = { we_are_vat_registered: registered, vat_rate: registered && rateKnown ? cfg.vat_rate : null,
                client_vat_position: position, treatment: null, known: true, vat: null, why: null,
                awaiting_tax_adviser_review: cfg.awaiting_tax_adviser_review };
    if(!registered){
      out.treatment = "NOT_REGISTERED_NO_VAT";
      out.vat = feeKnown ? 0 : null;
    } else if(!rateKnown){
      out.treatment = "UNDETERMINED"; out.known = false;
      out.why = "we are VAT-registered but no VAT rate is set, so the VAT on our fee cannot be worked out and is never treated as nil";
    } else if(position === "cannot_reclaim"){
      out.treatment = "COUNTED_CLIENT_CANNOT_RECLAIM";
      out.vat = feeKnown ? Math.round(fee * cfg.vat_rate * 100) / 100 : null;
    } else if(position === "can_reclaim"){
      out.treatment = "NOT_COUNTED_CLIENT_CAN_RECLAIM";
      out.vat = feeKnown ? 0 : null;
    } else {
      out.treatment = "UNDETERMINED"; out.known = false;
      out.why = "we do not know whether you can reclaim the VAT on our fee, so the relief after our fee and its VAT " +
                "cannot be worked out. It is not guessed either way, and we do not tell you not to claim";
    }
    return out;
  }

  /* PHASE 153b, 4 October 2026 - Word question 226 ("Can a client's answer
     about VAT on their building work tell us whether they can reclaim VAT on
     our fee?"). Our recommendation, for the tax adviser to check: only where
     the business that paid for the works is the one we would invoice and its
     VAT position has not changed (works_vat_same_business, asked only once we
     are VAT-registered). Then "Reclaimed in full" means it can reclaim VAT on
     our fee and "Not reclaimable (exempt)" means it cannot. Every other answer
     - partly, mixed, dispensing, zero-rated, not sure, none - and every case
     without that confirmation stays NOT KNOWN (null), which the no-claim test
     and the comparison treat as not known (N4). */
  function clientVatFromWorks(s){
    if(!s || s.works_vat_same_business !== true) return null;
    if(s.works_vat === "reclaim") return "can_reclaim";
    if(s.works_vat === "exempt") return "cannot_reclaim";
    return null;
  }

  /* PHASE 153b, 4 October 2026 - VAT IN THE FEE-VERSUS-BENEFIT COMPARISON
     (Word question 59, for the director). The same rule as the no-claim test
     (vatInNoClaim): VAT on our fee is counted only where we are VAT-registered
     and the client cannot reclaim it; a client who can is compared on the fee
     alone; a client whose position is not known gets no verdict unless the
     comparison comes out the same with and without the VAT (N4). Not
     registered (today), or the switch off: the comparison is returned
     untouched - not one field added. Where it acts it adds fee_vat (the
     vatInNoClaim report) and fee_counted, and `fee` stays the fee before VAT. */
  function withFeeVat(c, fee, ctx, taxRate, allowances, clientVat){
    if(!c || c.computed !== true) return c;
    if(CB_FEEGUARD.fee_comparison_counts_vat !== true) return c;
    var v = vatInNoClaim(fee, clientVat);
    if(v.treatment === "NOT_REGISTERED_NO_VAT") return c;
    var assessed = function(){ return CB_BENEFIT.assess({
      allowances: allowances, main: ctx && ctx.main, special: ctx && ctx.special, tax_rate: taxRate,
      period_start: ctx && ctx.period_start, is_company: ctx && ctx.is_company, years: ctx && ctx.years,
      first_year: ctx && ctx.first_year, profits: ctx && ctx.profits }); };
    var out;
    if(v.treatment === "COUNTED_CLIENT_CANNOT_RECLAIM" && typeof v.vat === "number"){
      out = CB_BENEFIT.compare(fee + v.vat, assessed());
      out.fee = c.fee; out.fee_counted = fee + v.vat;
    } else if(v.treatment === "NOT_COUNTED_CLIENT_CAN_RECLAIM"){
      out = c; out.fee_counted = c.fee;
    } else {
      /* Not known (or a registered flag with no usable rate): the verdicts
         stand only where the fee alone and the fee with VAT agree. */
      var rate = NO_CLAIM_VAT.vat_rate;
      var withVat = (typeof rate === "number" && isFinite(rate) && rate > 0 && typeof fee === "number")
        ? CB_BENEFIT.compare(Math.round(fee * (1 + rate) * 100) / 100, assessed()) : null;
      out = c;
      ["fee_exceeds_year_one_benefit", "fee_exceeds_cumulative_benefit"].forEach(function(k){
        if(!withVat || withVat[k] !== c[k]) out[k] = null; });
      out.fee_to_year_one_benefit = null; out.fee_to_cumulative_benefit = null;
      out.fee_counted = null;
    }
    out.fee_vat = v;
    return out;
  }

  function recommendationThreshold(fee, comparison, quoteWithheld, clientVat){
    var c = comparison || {};
    var line = NO_CLAIM_THRESHOLD.relief_after_fee_below;
    var feeKnown = typeof fee === "number" && isFinite(fee);
    var reliefKnown = c.computed === true && c.determined === true &&
                      typeof c.cumulative_benefit === "number" && isFinite(c.cumulative_benefit);
    /* PHASE 151b — the VAT on our fee, where there is any to count (above). */
    var v = vatInNoClaim(fee, clientVat);
    var determined = feeKnown && reliefKnown && v.known;
    var relief = reliefKnown ? c.cumulative_benefit : null;
    var counted = (feeKnown && v.known) ? fee + v.vat : null;
    var after = determined ? relief - counted : null;
    var fires = determined && after < line;

    function gbp(n){ return (n < 0 ? "-" : "") + "£" + Math.round(Math.abs(n)).toLocaleString("en-GB"); }

    /* The fee as the message states it. Unchanged wherever no VAT is in play,
       which is every case while we are not registered. The two VAT clauses are
       NEW CLIENT-FACING WORDING, AWAITING THE TAX ADVISER'S REVIEW (Phase 151b). */
    var feeWords = gbp(fee);
    var afterWords = "after our fee";
    if(v.treatment === "COUNTED_CLIENT_CANNOT_RECLAIM" && feeKnown){
      feeWords = gbp(fee) + " plus VAT of " + gbp(v.vat) + ", which you cannot reclaim, so " + gbp(counted) + " in all";
      afterWords = "after our fee and its VAT";
    } else if(v.treatment === "NOT_COUNTED_CLIENT_CAN_RECLAIM" && feeKnown){
      feeWords = gbp(fee) + " plus VAT, which you can reclaim and so is not counted here";
    }

    var message = null;
    if(fires && !quoteWithheld){
      message = "On these figures the tax relief to you over the first " + c.horizon_years +
        " years is about " + gbp(relief) + ", our fee is " + feeWords + ", and the relief left " +
        afterWords + " is " + gbp(after) + ". That is below " + gbp(line) + ", so we would " +
        "not normally recommend making this claim. The choice is yours: we will still " +
        "do the work if you want to go ahead.";
    }

    return {
      outcome: !determined ? "UNDETERMINED" : (fires ? "BELOW_THRESHOLD" : "AT_OR_ABOVE_THRESHOLD"),
      determined: determined,
      fires: fires,
      why: !determined
        ? (!feeKnown ? "there is no fee for this case yet, so the relief after our fee cannot be worked out"
                     : !reliefKnown ? "the tax relief for this case is not known exactly, so it is not compared with the threshold and is never treated as nil"
                                    : v.why)
        : null,
      threshold: line,
      relief: relief,
      relief_basis: NO_CLAIM_THRESHOLD.relief_basis,
      horizon_years: reliefKnown ? c.horizon_years : null,
      fee: feeKnown ? fee : null,
      /* PHASE 151b. `fee` above stays the fee before VAT, as every caller has
         read it since Phase 132e; `fee_counted` is what the test took off the
         relief (the fee, plus VAT only where it is counted), and `vat` says
         how VAT was treated and why. */
      fee_counted: counted,
      vat: v,
      relief_after_fee: after,
      /* Printed only where a quote is shown. Where the engagement gate has
         withheld the quote the fee is not printed here either; the outcome
         and the figures above are still returned for the person pricing it. */
      message: message,
      refuses_work: false,
      withholds_quote: false,
      moves_figure: false,
      client_chooses: true,
      awaiting_tax_adviser_review: NO_CLAIM_THRESHOLD.awaiting_tax_adviser_review
    };
  }

  return { RATE:RATE, readings:readings, display:display, DISCLOSURE:DISCLOSURE,
           MULTI_SITE_DISCOUNT:MULTI_SITE_DISCOUNT,
           NO_CLAIM_THRESHOLD:NO_CLAIM_THRESHOLD,
           NO_CLAIM_VAT:NO_CLAIM_VAT,
           recommendationThreshold:recommendationThreshold,
           clientVatFromWorks:clientVatFromWorks };
})();


/* ---------------------------------------------------------------------------
   CB_FEEGUARD - the two switches the fee-versus-benefit comparison waits on.
   PHASE 77, board item 12966924106. Built on the CB_CTA pattern above.

   WHAT THE COMPARISON FOUND, AND WHY IT IS NOT MINE TO ACT ON

   The fee is 3% of allowances identified (Q55 for the basis, Phase 74; the
   flat 3% rate from Phase 132e) and the disclosure attached to it says the fee
   "is not capped by, and may exceed, what you save in tax in a given year".
   That sentence was written as a general warning. On the one real competitor
   file we can see - Eureka invoice 8134/24, allowances identified GBP 73,740 -
   it is arithmetic. This finding was written at 5%, and at 5% the headline
   figures put the client out of pocket in year one (fee GBP 3,687.00 against
   GBP 3,405.36 of year-one relief, short by GBP 281.64). Re-derived at 3% in
   Phase 132e the HEADLINE finding reverses:

     our fee, 3% of 73,740                                  GBP 2,212.20
     tax relieved in year one (18%/6% WDA at a 40% rate)     GBP 3,405.36
                                                            ------------
     on headline figures the client is ahead in year one by GBP 1,193.16

   but the profits constraint still bites. The real client's letting profits
   were GBP 2,525, so of the GBP 8,513 of allowance available in year one only
   part could be used and the rest became a loss carried forward: year one
   actually relieved GBP 1,010.00, against which a 3% fee of GBP 2,212.20 still
   exceeds the year-one cash by GBP 1,202.20. The competitor reported a
   realised saving across two years of GBP 2,509.80 against their own fee of
   GBP 3,539.52 including VAT. So the exposure is real on this file, and it is
   a profits question rather than a headline-rate one.

   THREE THINGS COULD BE DONE ABOUT THAT AND ALL THREE ARE SOMEBODY ELSE'S CALL:
     (a) CAP the fee at the year-one benefit             -> fee_cap_at_year_one_benefit
     (b) WARN, case by case, and proceed                 -> fee_warn_when_exceeds_benefit
     (c) ADJUST THE PERCENTAGE for the case. Lakhbir confirmed when the rate
         was 5% that it is a variable sales discusses with the client; the 3%
         decision adds a discretionary multi-site discount whose largest size
         and approver are not yet decided (CB_FEE.MULTI_SITE_DISCOUNT). This
         option needs no switch - it needs a NUMBER. The comparison computes
         it: breakeven_fee_rate_year_one is the percentage at which the fee
         stops exceeding the year-one benefit on this client's facts. On the
         Eureka case on headline figures that number is 4.62%, which is above
         3%; on its real profits it is 1.37%.

   BOTH SWITCHES BELOW ARE OFF AND NEITHER IS MINE TO TURN ON. With both off,
   the rendered fee and the disclosure are exactly what shipped before this
   phase. What changed is that the comparison is now COMPUTED AND RETURNED on
   every call, switch or no switch, so the moment a decision lands the number
   is already there for whoever renders it. Raised for decision as Q90.
   --------------------------------------------------------------------------- */
var CB_FEEGUARD = {

  /* Q90(a). ON => the rendered fee is the LOWER of the fee and the tax the
     client is modelled to actually relieve in year one, and the uncapped
     figure is kept alongside it so the discount is visible rather than silent.
     Only ever caps where the benefit model is DETERMINED - capping against a
     bounded range would be picking a number out of a range on the client's
     behalf, in the direction that suits us to be seen doing.
     ON => our revenue falls on exactly the clients who can least afford it,
     which is the point of it and also the reason it is not a build decision. */
  fee_cap_at_year_one_benefit: false,

  /* Q90(b). ON => a second, CASE-SPECIFIC sentence is attached alongside the
     standing disclosure wherever the comparison says the fee exceeds the
     year-one benefit. It changes the amount by nothing.
     The standing DISCLOSURE is NOT replaced, reworded or softened by this
     switch and must not be: it is a legal-facing sentence and it applies to
     every client whether or not this particular one trips the comparison. */
  fee_warn_when_exceeds_benefit: false,

  /* Word question 59 - PHASE 153b, 4 October 2026. For the director, who asks
     the accountant. ON => once we are VAT-registered, the fee-versus-benefit
     comparison counts VAT on our fee where the client cannot reclaim it, as
     the no-claim test already does (CB_FEE.withFeeVat). It does NOTHING while
     we are not registered, on or off. Off is today's comparison: the fee
     alone. A funnel switch like the two above, not a CB_CTA tax switch. */
  fee_comparison_counts_vat: false
};


/* ---------------------------------------------------------------------------
   CB_BENEFIT - what the client actually gets back, and when.
   PHASE 77, board item 12966924106.

   THE DEFECT THIS CLOSES. The fee module computed what we charge and attached
   a sentence conceding that it may exceed what the client saves. Nothing
   anywhere computed what the client saves. So the sentence could never be
   checked against a case: it was equally true, and equally uninformative, on a
   client for whom it was wildly wrong and on a client for whom it was exact.
   A disclosure nobody can evaluate is a disclaimer, not a disclosure.

   WHAT IT DOES. Writes down the allowances year by year at the rates the
   engine already holds, applies the client's marginal rate, and reports the
   tax relieved in year one and cumulatively over a five-year horizon.

   FOUR RULES IT IS BUILT ON.

   1. NO RATE IS RESTATED HERE. Every rate comes from CB_RATES - the WDA rates,
      the 2026 main-pool change and its CA23222 straddle hybrid, and the
      first-year reliefs. Rulebook I rule 7.1, and LEG-E1's whole point.

   2. UNKNOWN IS BOUNDED, NEVER GUESSED. Three facts change the answer and are
      routinely absent: the main/special pool split (CB_POOL refuses to guess
      it and so does this), the chargeable period start (which decides 18% or
      14% on the main pool), and, where AIA is in play, which pool it is
      allocated against (Rulebook I question I-Q5, open). Where one is unknown
      this module runs the scenarios AT BOTH ENDS and returns a RANGE. It never
      picks a midpoint, and the fee-exceeds-benefit boolean stays null unless
      every scenario in the range agrees.

   3. NO ENTITLEMENT IS INVENTED. AIA, full expensing and the two first-year
      allowances change year one enormously - full expensing takes a main-pool
      figure from 14% relieved to 100% relieved - which is exactly why they are
      not applied unless the caller passes an entitlement that the engine has
      actually established. reliefsEstablished() below reads the session and,
      on every case the shipped question set can currently produce, returns
      nothing established and names the fact that is missing. That is not a
      stub. It is the true answer, and it is a finding: see NOT-ESTABLISHED
      below.

   4. THE PROFITS CONSTRAINT IS MODELLED WHERE IT IS KNOWN AND DECLARED WHERE
      IT IS NOT. An allowance only relieves tax against profits. Where per-year
      profits are supplied the model uses them and carries the excess forward
      as a loss; where they are not, it relieves in full and says so in the
      assumptions. The unconstrained figure is the OPTIMISTIC one, so a fee
      that already exceeds it exceeds the real benefit by more.

   NOT-ESTABLISHED - A FINDING, NOT A GAP IN THIS MODULE.

   CB_CASH gate 2 reads s.aia_headroom and understands exactly three values:
   "none", "unsure" and undefined. Nothing anywhere sets it to a headroom
   AMOUNT, and no question in any of the five sector flows asks for one. The
   same is true of s.sufficient_profit, which gate 1 reads. So the two facts
   that would let this module apply AIA, or constrain relief to profits, are
   read by the engine and captured by nothing. Raised as Q91.

   Until they are captured, the honest model on every real case is
   writing-down allowances only, unconstrained by profits - which is the
   OPTIMISTIC end. The machinery below is built, exercised by the harness and
   correct; it is waiting on two questions, not on code.
   --------------------------------------------------------------------------- */
var CB_BENEFIT = (function(){

  var HORIZON = 5;            /* five years, per the modelling brief */
  var MONTHS_IN_PERIOD = 12;

  function isNum(v){ return typeof v === "number" && isFinite(v); }
  function pos(v){ return isNum(v) && v > 0 ? v : 0; }

  /* ---- chargeable periods ------------------------------------------------
     A 12-month period from startISO. Real periods are not always 12 months and
     CB_RATES.hybridMainRate takes the actual dates, so nothing here assumes a
     12-month period is correct for a given client - it is the modelling
     assumption, and assess() declares it as one. */
  function endOf(startISO){
    var d = new Date(startISO + "T00:00:00Z");
    if(isNaN(d.getTime())) return null;
    d.setUTCMonth(d.getUTCMonth() + MONTHS_IN_PERIOD);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  function nextStart(startISO){
    var d = new Date(startISO + "T00:00:00Z");
    if(isNaN(d.getTime())) return null;
    d.setUTCMonth(d.getUTCMonth() + MONTHS_IN_PERIOD);
    return d.toISOString().slice(0, 10);
  }

  /* ---- what the engine has actually established --------------------------
     Reads ONLY facts the shipped engine already carries. Every branch that
     would ADD a first-year relief requires an affirmative known value; an
     absent or "unsure" fact leaves the relief off and names itself. This is
     the same discipline CB_S187A calls "unknown is not a branch", pointed the
     other way: there, unknown never relieves the client of a restriction;
     here, unknown never grants an acceleration. */
  function reliefsEstablished(s, dom){
    s = s || {};
    var out = { aia:0, aia_to:null, full_expensing:false, fya_special:false,
                fya_new:false, established:[], missing:[] };

    /* Nothing accelerates a claim that cannot reach an open return at all.
       The engine already says so in its own speed narrative. */
    if(s.return_in_time !== true){
      out.missing.push("the return is not established as open, so no first-year relief is modelled - the relief still stands, it arrives as writing-down allowances");
      return out;
    }

    /* AIA. CB_CASH gate 2 is the only reader of aia_headroom in the engine and
       it recognises "none" and "unsure" and nothing else. A numeric headroom is
       what would switch AIA on here, and no question captures one - Q91. */
    if(s.aia_headroom === "none" || s.aia_used_elsewhere === "yes"){
      out.missing.push("no Annual Investment Allowance headroom is left this period, so none is modelled");
    } else if(isNum(s.aia_headroom) && s.aia_headroom > 0){
      out.aia = Math.min(s.aia_headroom, CB_RATES.FIRST_YEAR.aia_limit);
      out.aia_to = (s.aia_allocation === "special_first" || s.aia_allocation === "main_first")
                     ? s.aia_allocation : null;
      out.established.push("Annual Investment Allowance headroom of " + out.aia + " stated for this period");
      if(out.aia_to === null)
        out.missing.push("which pool the AIA is allocated against is not stated - Rulebook I question I-Q5 is open, so both orderings are modelled and the answer comes back as a range");
    } else {
      out.missing.push("Annual Investment Allowance headroom for this period has not been captured - no question asks for it (Q91), so no AIA is modelled and the figure below is the slower of the two possibilities");
    }

    /* Full expensing and the 50% FYA. Companies only, NEW plant only. The
       engine's own speed narrative already states that a second-hand purchase
       cannot use full expensing; this is that sentence made computable. */
    var isCompany = s.claimant_type === "company";
    /* PHASE 159e (OUR READING, put to the tax adviser): a building bought NEW AND
       UNUSED from the developer who built it is not second-hand - nobody has used
       its fixtures - so it is not barred here. Only on a known yes (N4). */
    var secondHand = (dom === "purchase") && s.bought_new_from_developer !== true;
    if(secondHand){
      out.missing.push("a second-hand purchase cannot use full expensing or a first-year allowance - the fixtures are not new and unused");
    } else if(!isCompany){
      out.missing.push("full expensing and the 50% special-rate allowance are companies only");
    } else if(s.new_and_unused !== true){
      out.missing.push("the plant has not been established as new and unused, which both full expensing and the first-year allowances require");
    } else {
      out.full_expensing = true;
      out.fya_special = true;
      out.established.push("company spend on new and unused plant - full expensing on the main-rate element and the 50% allowance on the special-rate element");
    }

    /* The s.45U 40% allowance. Main-rate only, new and unused only, and the
       expenditure must ACTUALLY have been incurred on or after 1 January 2026 -
       the s.12 deeming is disapplied for this test (CA23195A, Rulebook G
       finding G-11). Unincorporated claimants get this one and not the two
       above, which is the point most likely to be got wrong in a partnership
       claim (Rulebook I question I-Q1). */
    if(!secondHand && s.new_and_unused === true && typeof s.expenditure_incurred === "string" &&
       s.expenditure_incurred >= CB_RATES.FYA_NEW_FROM){
      out.fya_new = true;
      out.established.push("expenditure actually incurred on or after " + CB_RATES.FYA_NEW_FROM +
                           " on new main-rate plant - the s.45U 40% first-year allowance");
    }

    return out;
  }

  /* ---- one deterministic schedule ---------------------------------------
     Everything here is decided before it is called. assess() is the thing that
     decides what to do about the unknowns. */
  function schedule(o){
    var years   = o.years || HORIZON;
    var rate    = o.tax_rate;
    var isCo    = !!o.is_company;
    var profits = o.profits || null;
    var fy      = o.first_year || {};

    var mainLeft = pos(o.main), srLeft = pos(o.special);
    var totalExpenditure = mainLeft + srLeft;

    /* Year-one first-year reliefs, applied to the expenditure before any of it
       reaches a pool. Order matters: AIA is allocable and is taken first
       because the taxpayer chooses where to put it (CA23084); what survives it
       is then offered to the reliefs that are tied to one pool. */
    var fyRelieved = 0;
    var deferMain = 0, deferSr = 0;   /* balances that reach a pool from period 2 */
    var applied = [];

    var aia = Math.min(pos(fy.aia), CB_RATES.FIRST_YEAR.aia_limit);
    if(aia > 0){
      var order = (fy.aia_to === "main_first") ? ["main", "special"] : ["special", "main"];
      for(var k = 0; k < order.length && aia > 0; k++){
        if(order[k] === "special"){
          var takeS = Math.min(aia, srLeft);
          srLeft -= takeS; aia -= takeS; fyRelieved += takeS * CB_RATES.FIRST_YEAR.aia;
          if(takeS > 0) applied.push("AIA " + takeS + " against special-rate expenditure");
        } else {
          var takeM = Math.min(aia, mainLeft);
          mainLeft -= takeM; aia -= takeM; fyRelieved += takeM * CB_RATES.FIRST_YEAR.aia;
          if(takeM > 0) applied.push("AIA " + takeM + " against main-rate expenditure");
        }
      }
    }

    if(fy.full_expensing && mainLeft > 0){
      fyRelieved += mainLeft * CB_RATES.FIRST_YEAR.full_expensing;
      applied.push("full expensing on " + mainLeft + " of main-rate plant");
      mainLeft = 0;
    } else if(fy.fya_new && mainLeft > 0){
      /* 40% now; the remaining 60% gets writing-down allowances FROM THE NEXT
         chargeable period, not this one (Rulebook I section 3.1). */
      var f40 = mainLeft * CB_RATES.FIRST_YEAR.fya_new;
      fyRelieved += f40;
      deferMain += mainLeft - f40;
      applied.push("s.45U 40% first-year allowance on " + mainLeft + " of main-rate plant");
      mainLeft = 0;
    }

    if(fy.fya_special && srLeft > 0){
      var f50 = srLeft * CB_RATES.FIRST_YEAR.fya_special;
      fyRelieved += f50;
      deferSr += srLeft - f50;
      applied.push("50% first-year allowance on " + srLeft + " of special-rate plant");
      srLeft = 0;
    }

    var mainPool = mainLeft, srPool = srLeft;
    var rows = [], lossBf = 0, cumulative = 0, cumulativeAllowance = 0;
    var pStart = o.period_start || null;

    for(var i = 0; i < years; i++){
      if(i === 1){ mainPool += deferMain; srPool += deferSr; }

      var pEnd = pStart ? endOf(pStart) : null;
      var mRate = (pStart && pEnd) ? CB_RATES.hybridMainRate(pStart, pEnd, isCo) : o.main_wda_rate;
      if(!isNum(mRate)) mRate = o.main_wda_rate;
      /* PHASE 159e (C13): the special rate pool's rate by date too - 8% before
         April 2019, blended across the change - and (C17) a pool of GBP 1,000 or
         less written off in full (s.56A). */
      var sRate = (pStart && pEnd) ? CB_RATES.specialRate(pStart, pEnd, isCo) : null;
      if(!isNum(sRate)) sRate = isNum(o.special_wda_rate) ? o.special_wda_rate : CB_RATES.WDA.special;

      var mWda = mainPool * mRate, sWda = srPool * sRate;
      var smallMain = mainPool > 0 && mainPool <= CB_RATES.SMALL_POOL_LIMIT;
      var smallSr = srPool > 0 && srPool <= CB_RATES.SMALL_POOL_LIMIT;
      if(smallMain) mWda = mainPool;
      if(smallSr) sWda = srPool;
      mainPool -= mWda; srPool -= sWda;

      var allowance = (i === 0 ? fyRelieved : 0) + mWda + sWda;
      var available = allowance + lossBf;
      var used, lossCf;
      if(profits && isNum(profits[i])){
        var p = Math.max(0, profits[i]);
        used = Math.min(available, p);
        lossCf = available - used;
      } else {
        used = available; lossCf = 0;
      }
      lossBf = lossCf;

      var relief = used * rate;
      cumulative += relief;
      cumulativeAllowance += allowance;

      rows.push({
        year: i + 1,
        period_start: pStart, period_end: pEnd,
        main_wda_rate: mRate, special_wda_rate: sRate,
        first_year_allowance: (i === 0 ? fyRelieved : 0),
        main_wda: mWda, special_wda: sWda,
        small_pool_main: smallMain, small_pool_special: smallSr,
        allowance: allowance,
        relieved: used, loss_carried_forward: lossCf,
        relief: relief,
        main_pool_cf: mainPool, special_pool_cf: srPool
      });

      if(pStart) pStart = nextStart(pStart);
    }

    return {
      rows: rows,
      expenditure: totalExpenditure,
      first_year_reliefs_applied: applied,
      year_one_benefit: rows.length ? rows[0].relief : null,
      cumulative_benefit: cumulative,
      cumulative_allowance: cumulativeAllowance,
      horizon_years: years
    };
  }

  /* ---- the scenario builder ---------------------------------------------
     One scenario where every fact is known; two, four or eight where they are
     not. The RANGE is the honest output of an unknown, and it is the reason
     this module can answer on a case that has never seen a surveyor. */
  function assess(input){
    input = input || {};
    var rate = input.tax_rate;
    if(!isNum(rate) || rate <= 0)
      return { modelled:false, why:"no marginal tax rate for this client - the entity type and, in Scotland, the band decide it", scenarios:[] };

    var haveSplit = isNum(input.main) && isNum(input.special) && (input.main + input.special) > 0;
    var total = haveSplit ? (input.main + input.special)
                          : (isNum(input.allowances) ? input.allowances : null);
    if(!isNum(total) || total <= 0)
      return { modelled:false, why:"the allowances identified for this case have not been computed yet", scenarios:[] };

    var years = input.years || HORIZON;
    var unknowns = [], assumptions = [];

    /* dimension 1 - the pool split */
    var splits;
    if(haveSplit){
      splits = [{ label:null, main:input.main, special:input.special }];
    } else {
      splits = [{ label:"all main-rate (fastest relief)",    main:total, special:0 },
                { label:"all special-rate (slowest relief)", main:0,     special:total }];
      unknowns.push("the main/special-rate pool split is not determined, so the answer is bounded by the two extremes rather than guessed - the same refusal CB_POOL makes");
    }

    /* dimension 2 - the main-pool WDA rate, which the period start decides */
    var rates;
    if(typeof input.period_start === "string" &&
       !isNaN(new Date(input.period_start + "T00:00:00Z").getTime())){
      rates = [{ label:null, period_start:input.period_start, main_wda_rate:null }];
      assumptions.push("periods are modelled as 12 months from " + input.period_start +
                       "; the main-pool rate for each is taken from the rate table, including the straddle hybrid where a period crosses the 2026 change");
    } else {
      rates = [{ label:"pre-2026 main rate",  period_start:null, main_wda_rate:CB_RATES.WDA.main_2012_to_2026 },
               { label:"from-2026 main rate", period_start:null, main_wda_rate:CB_RATES.WDA.main_from_2026 }];
      unknowns.push("the chargeable period start is not known, so the main-pool rate could be either side of the 2026 change and both are modelled");
    }

    /* dimension 3 - where an available AIA is allocated (Rulebook I I-Q5) */
    var fyIn = input.first_year || {};
    var allocations;
    if(pos(fyIn.aia) > 0 && fyIn.aia_to !== "main_first" && fyIn.aia_to !== "special_first"){
      allocations = [{ label:"AIA to special-rate first", aia_to:"special_first" },
                     { label:"AIA to main-rate first",    aia_to:"main_first" }];
      unknowns.push("which pool the Annual Investment Allowance is set against is not stated - Rulebook I question I-Q5 is open, so both orderings are modelled");
    } else {
      allocations = [{ label:null, aia_to:fyIn.aia_to || "special_first" }];
    }

    if(!input.profits)
      assumptions.push("relief is modelled as taken in full each year - there is no profits figure for this client, so nothing is deferred as a loss. Where profits are lower than the allowance the real benefit arrives later and is smaller in year one than shown");

    var scenarios = [];
    for(var a = 0; a < splits.length; a++)
      for(var b = 0; b < rates.length; b++)
        for(var c = 0; c < allocations.length; c++){
          var fy = {
            aia: pos(fyIn.aia), aia_to: allocations[c].aia_to,
            full_expensing: !!fyIn.full_expensing,
            fya_special: !!fyIn.fya_special,
            fya_new: !!fyIn.fya_new
          };
          var sc = schedule({
            main: splits[a].main, special: splits[a].special,
            tax_rate: rate, years: years, is_company: !!input.is_company,
            period_start: rates[b].period_start, main_wda_rate: rates[b].main_wda_rate,
            first_year: fy, profits: input.profits || null
          });
          sc.label = [splits[a].label, rates[b].label, allocations[c].label]
                       .filter(function(x){ return !!x; }).join(", ") || "determined";
          scenarios.push(sc);
        }

    var y1 = scenarios.map(function(s){ return s.year_one_benefit; });
    var cu = scenarios.map(function(s){ return s.cumulative_benefit; });
    var determined = scenarios.length === 1;

    return {
      modelled: true, why: null,
      determined: determined,
      allowances: total,
      tax_rate: rate,
      horizon_years: years,
      scenarios: scenarios,
      year_one_benefit:   determined ? y1[0] : null,
      cumulative_benefit: determined ? cu[0] : null,
      year_one_benefit_range:   [Math.min.apply(null, y1), Math.max.apply(null, y1)],
      cumulative_benefit_range: [Math.min.apply(null, cu), Math.max.apply(null, cu)],
      unknowns: unknowns,
      assumptions: assumptions
    };
  }

  /* ---- the comparison ----------------------------------------------------
     Returned on every fee call whether or not any switch is on, and returned
     with computed:false and a reason where it cannot be computed, because a
     field that is sometimes absent altogether is a field no caller will build
     against.

     THE BOOLEAN IS DELIBERATELY THREE-VALUED. true where the fee exceeds the
     year-one benefit on EVERY scenario in the range, false where it exceeds it
     on none, null where the range straddles - because on a case where the
     answer depends on a fact nobody has established, "true" and "false" are
     both assertions we have not earned. */
  function compare(fee, a){
    if(!a || !a.modelled)
      return { computed:false, why:(a && a.why) || "no benefit model for this case",
               determined:false, fee:(isNum(fee) ? fee : null), allowances:null,
               horizon_years:null,
               year_one_benefit:null, cumulative_benefit:null,
               year_one_benefit_range:null, cumulative_benefit_range:null,
               fee_to_year_one_benefit:null, fee_to_cumulative_benefit:null,
               fee_to_year_one_benefit_range:null, fee_to_cumulative_benefit_range:null,
               fee_exceeds_year_one_benefit:null, fee_exceeds_cumulative_benefit:null,
               breakeven_fee_rate_year_one:null, breakeven_fee_rate_cumulative:null,
               breakeven_fee_rate_year_one_range:null,
               breakeven_fee_rate_cumulative_range:null,
               unknowns:[], assumptions:[] };

    var y1lo = a.year_one_benefit_range[0], y1hi = a.year_one_benefit_range[1];
    var culo = a.cumulative_benefit_range[0], cuhi = a.cumulative_benefit_range[1];

    function ratio(f, v){ return (isNum(v) && v > 0 && isNum(f)) ? f / v : null; }
    function verdict(f, lo, hi){
      if(!isNum(f)) return null;
      if(f > hi)  return true;     /* exceeds even the most favourable scenario */
      if(f <= lo) return false;    /* exceeds none of them */
      return null;                 /* the range straddles - not ours to call */
    }

    return {
      computed: true, why: null,
      determined: a.determined,
      fee: fee,
      allowances: a.allowances,
      horizon_years: a.horizon_years,

      year_one_benefit: a.year_one_benefit,
      cumulative_benefit: a.cumulative_benefit,
      year_one_benefit_range: a.year_one_benefit_range,
      cumulative_benefit_range: a.cumulative_benefit_range,

      fee_to_year_one_benefit:   a.determined ? ratio(fee, a.year_one_benefit)   : null,
      fee_to_cumulative_benefit: a.determined ? ratio(fee, a.cumulative_benefit) : null,
      fee_to_year_one_benefit_range:   [ratio(fee, y1hi), ratio(fee, y1lo)],
      fee_to_cumulative_benefit_range: [ratio(fee, cuhi), ratio(fee, culo)],

      fee_exceeds_year_one_benefit:   verdict(fee, y1lo, y1hi),
      fee_exceeds_cumulative_benefit: verdict(fee, culo, cuhi),

      /* The third option, and the one Lakhbir has already said is live: the fee
         rate (3% from Phase 132e, with a discretionary multi-site discount) is
         a variable sales discusses with the client. This is the rate at
         which the fee stops exceeding the benefit on THIS client's facts. It
         decides nothing - it is the number the decision needs. */
      breakeven_fee_rate_year_one:   a.determined ? ratio(a.year_one_benefit, a.allowances)   : null,
      breakeven_fee_rate_cumulative: a.determined ? ratio(a.cumulative_benefit, a.allowances) : null,
      breakeven_fee_rate_year_one_range:   [ratio(y1lo, a.allowances), ratio(y1hi, a.allowances)],
      breakeven_fee_rate_cumulative_range: [ratio(culo, a.allowances), ratio(cuhi, a.allowances)],

      unknowns: a.unknowns,
      assumptions: a.assumptions
    };
  }

  /* The case-specific sentence, held here rather than in the fee module so
     that the standing disclosure stays the one sentence it has always been.
     Only ever reached when CB_FEEGUARD.fee_warn_when_exceeds_benefit is on. */
  function warning(c){
    if(!c || !c.computed || c.fee_exceeds_year_one_benefit !== true) return null;
    return "On the figures for this property our fee is more than the tax you "+
           "would actually save in the first year. The allowances are not lost "+
           "— they carry on relieving tax in later years — but the fee "+
           "falls due now, so across five years you would be ahead and in year "+
           "one you would not.";
  }

  return { HORIZON:HORIZON, schedule:schedule, assess:assess, compare:compare,
           warning:warning, reliefsEstablished:reliefsEstablished,
           endOf:endOf, nextStart:nextStart };
})();



/* ===========================================================================
   CB_GATE_CONFIG and CB_GATE — the engagement gate.  PHASE 113d.
   Board item 13005159647.

   WHAT IT IS. Four documents on this board specify a control that refuses to
   issue an automatic quote when the expected fee would not cover what the job
   costs us, and routes instead to "we will come back to you with a price":

     the minimum-fee options paper, S9      the sentence itself
     the minimum-fee research, S7.3         two requirements the others omit
     the business plan, S6                  specified into the intake journey,
                                            and NOT YET DECIDED
     the rate card, S3 step 5 floor 2       a precondition of a fee going out

   Until this module it was implemented NOWHERE, and a pricing panel on this
   very page claimed it existed until Phase 112 removed the claim.

   WHY IT IS NOT A REFINEMENT ANY MORE. On the superseded fee base the per-
   sector minimum caught almost every small job. When the fee was 5% of the
   allowances identified (Q55) a year-one loss band sat just ABOVE each
   sector's minimum-fee crossover, where no minimum could see it. From Phase
   132e there is NO minimum fee at all - the fee is a flat 3% of the
   allowances identified (Lakhbir, answer read 15 September 2026) - so there
   is no floor under ANY small job, and every job whose 3% fee is below its
   loaded cost loses money. This gate is now the only mechanism that reaches
   any of them. The quotes it stops at 120 jobs a year and at 25 are
   re-derived from phase9/caprebate-job-economics.cjs, not restated here.

   IT TESTS THE FEE, NEVER THE PURCHASE PRICE, and the reason has changed.
   The old reason was that claimant type moved the threshold; it does not, and
   on the decided base the claimant's tax rate does not enter our fee at all.
   The reason now is that the loaded cost varies 2.2 times across the sectors
   and by more than that with annual volume, and only a fee-side test tracks
   both. There is no purchase price anywhere in this module's inputs.

   THERE IS NO COST MODEL IN HERE, AND THERE MUST NEVER BE ONE. The arithmetic
   is 04-phase-work/phase9/caprebate-job-economics.cjs, which was built and
   tested before this gate existed. This module is a DECISION LAYER over it:
   the costing is INJECTED as a function, and Suite T of the regression harness
   wires the real module in and asserts the gate's threshold is that module's
   output rather than a copy of it. A second calculator here would drift from
   that one and be wrong in whichever direction suited whoever touched it last.
   =========================================================================== */

/* ---------------------------------------------------------------------------
   CB_GATE_CONFIG — the switch, and the three inputs the gate cannot invent.
   Built on the CB_CTA / CB_FEEGUARD pattern: built, tested, and shipped OFF.
   SWITCHED ON BY PHASE 132e (16 September 2026) on Lakhbir's decision, with
   the volume he gave. It is a FUNNEL switch - it decides whether a quote is
   given automatically - and not an engine tax switch: it moves no tax figure
   and is not one of the CB_CTA switches the extraction verifier counts.
   --------------------------------------------------------------------------- */
var CB_GATE_CONFIG = {

  /* WHETHER THE GATE FIRES AT ALL WAS A COMMERCIAL DECISION, AND IT IS MADE.
     Lakhbir Dhillon, in the answer box under "Do we switch the engagement gate
     on - and how many jobs are we actually going to do this year?": (a) "Yes",
     (b) "120". Answer read 15 September 2026; built 16 September 2026.
     ON => a fee below the line returns the routing outcome instead of a
     figure. OFF was this page's behaviour before; Suite T still proves what
     off does, field by field, by flipping it. */
  enabled: true,

  requires: "Decided. Lakhbir Dhillon switched the gate on and gave 120 jobs "+
    "this year (answer read 15 September 2026, built 16 September 2026, "+
    "Phase 132e). 120 is about five to seven times the business plan's own "+
    "volume (16 jobs in year one; the papers use 25), and the gate lets more "+
    "small jobs through at 120 than it would at 25. STILL AN ESTIMATE: the "+
    "loaded cost is computed on the GBP 60,000 overhead placeholder and on "+
    "estimated, not quoted, surveyor and tax adviser fees, and every answer "+
    "the gate gives says so (cost_basis_is_a_placeholder). The gate also needs "+
    "its costing injected by whatever runs it: on this page it has none, so it "+
    "is UNDETERMINED on every case and refuses nothing.",

  /* S7.3, FIRST REQUIREMENT: ONE config value naming the delivery scenario we
     are ACTUALLY running, rather than a cost hard-coded at the point of use.
     When the section 7.2 step-down fires — a surveyor has signed a desk pack
     with material changes only, the measured surveyor cost is at or below
     GBP 750 across three jobs, and CTA involvement has run at one job in four
     across eight — this becomes "DESK_ONLY" and the gate moves with it HERE,
     in one place, and nowhere else.
     Today it is S1, surveyor-led, because that is what we will actually be
     running: the desktop pack's judgement sections are deliberately empty
     pending a surveyor's correction pass. */
  delivery_scenario: "SURVEYOR_VISIT",

  /* S7.3, SECOND REQUIREMENT: the CURRENT YEAR'S ACTUAL job volume.
     SUPPLIED BY LAKHBIR: 120 (answer read 15 September 2026). It was a named
     null until then, and it was never defaulted to 100.
     THE WARNING THAT KEPT IT NULL STILL APPLIES TO THE NUMBER GIVEN. At 25
     jobs a year the dental loaded cost is GBP 5,390; at 120 it is GBP 3,490.
     If the year's real volume falls short of 120, this line passes jobs that
     lose money at the volume actually done. Change it here, in one place, when
     the count is known. Removing it (null, or anything that is not a positive
     number, "not sure" included) makes the gate UNDETERMINED again - never
     optimistic. */
  jobs_per_year: 120,

  /* The 25% of "loaded cost plus a 25% target margin". Restated from
     phase9/caprebate-job-economics.cjs GATE.target_margin because this page
     cannot require that file; Suite T asserts the two are equal. */
  target_margin: 0.25,

  /* THE COSTING, INJECTED. A function (sector, scenario, jobsPerYear) that
     returns {known:true, loaded:<number>} or {known:false, parameter:<string>}.
     phase9/caprebate-job-economics.cjs exports costingForGate() with exactly
     that contract. It is null on this page because the page has no back office
     and makes no calls at all — with it null the gate is UNDETERMINED, which
     is honest, rather than falling back to a number invented here. */
  costing: null
};

var CB_GATE = (function(){

  /* The sentence the four documents specify, character for character. It is
     not a message about an error and must not be reworded into one: the client
     is being told a person will price the job, which is true. */
  var COME_BACK = "we will come back to you with a price";

  var OUTCOMES = {
    PASS:         "the expected fee covers the loaded cost plus the target margin",
    FIRE:         "the expected fee is below the loaded cost plus the target margin",
    UNDETERMINED: "at least one input is not known, so the gate neither passes nor fires"
  };

  function num(v){ return typeof v === "number" && isFinite(v); }

  /* -------------------------------------------------------------------------
     assess(input) — input carries ONLY {fee, sector}. Everything else comes
     from CB_GATE_CONFIG, which is the point of S7.3's "one config value".

     THE SHAPE IS THE SAME ON EVERY PATH. Every field is present on every
     return, null where it is not known. Phase 77 learned this the expensive
     way: a field that is sometimes simply absent is one no caller builds
     against, and the refusal path is exactly where a caller most needs it.
     ----------------------------------------------------------------------- */
  function assess(input){
    var i = input || {}, cfg = CB_GATE_CONFIG, missing = [];

    /* (1) THE FEE. N4 lives here and it is one line: a fee is usable only if
       it is a positive number. "not sure" is a string and is not a number;
       undefined is not a number; null is not a number. THERE IS DELIBERATELY
       NO SPECIAL CASE FOR THE "not sure" STRING — the whole defect N4 names is
       code that handles the answer it was shown and not the answer it was
       never given, so the two must travel the SAME line of code, not two lines
       that happen to agree today. */
    var fee = (num(i.fee) && i.fee > 0) ? i.fee : null;
    if(fee === null) missing.push("expected_fee");

    /* (2) THE SECTOR. Loaded cost varies 2.2x across the five, so a gate that
       did not know the sector would be guessing which cost base to use. */
    var sector = (typeof i.sector === "string" && i.sector) ? i.sector : null;
    if(sector === null) missing.push("sector");

    /* (3) THE VOLUME. Never defaulted. See the config note above. */
    var volume = (num(cfg.jobs_per_year) && cfg.jobs_per_year > 0)
                   ? cfg.jobs_per_year : null;
    if(volume === null) missing.push("jobs_per_year");

    /* (4) THE SCENARIO. */
    var scenario = (typeof cfg.delivery_scenario === "string" && cfg.delivery_scenario)
                   ? cfg.delivery_scenario : null;
    if(scenario === null) missing.push("delivery_scenario");

    /* (5) THE MARGIN. */
    var margin = (num(cfg.target_margin) && cfg.target_margin >= 0 &&
                  cfg.target_margin < 1) ? cfg.target_margin : null;
    if(margin === null) missing.push("target_margin");

    /* (6) THE COSTING. Injected, never computed here. */
    if(typeof cfg.costing !== "function") missing.push("costing");

    /* The cost is only asked for once everything it needs is present, so a
       costing function is never handed a null to interpret. */
    var loaded = null, cost = null;
    if(missing.length === 0){
      cost = cfg.costing(sector, scenario, volume);
      if(cost && cost.known === true && num(cost.loaded) && cost.loaded > 0){
        loaded = cost.loaded;
      } else {
        missing.push((cost && cost.parameter) ? cost.parameter : "loaded_cost");
      }
    }

    var determined = missing.length === 0;
    var threshold = determined ? loaded * (1 + margin) : null;

    /* FIRE and PASS are the only two determined outcomes, and the comparison
       is the whole of the decision. Everything above this line is about
       whether we are entitled to make it. */
    var outcome = !determined ? "UNDETERMINED"
                : (fee < threshold ? "FIRE" : "PASS");

    return {
      outcome: outcome,
      determined: determined,
      why: OUTCOMES[outcome],

      /* Which input stopped it, for an operator reading one line, and all of
         them, so the ordering of the checks above hides nothing. */
      parameter: determined ? null : missing[0],
      missing: missing,

      expected_fee: fee,
      loaded_cost: loaded,
      threshold: threshold,
      shortfall: (determined && outcome === "FIRE") ? threshold - fee : null,

      sector: sector,
      delivery_scenario: scenario,
      jobs_per_year: volume,
      target_margin: margin,

      /* CARRIED FROM THE COSTING, NOT DECIDED HERE. The loaded cost behind a
         determined answer is computed on the GBP 60,000 overhead placeholder
         unless a real figure was supplied, and on estimated rather than quoted
         surveyor costs. That does not make the answer unknown and the gate is
         not blocked on it — the placeholder is the published paper's own input
         and a gate that refused to run without a measured overhead could never
         run. But a decision taken on it is taken on an estimate and says so. */
      cost_basis_is_a_placeholder: cost ? !!cost.overhead_is_placeholder : null,

      /* What ON would do. Reported on every call, switch or no switch, so the
         moment the decision lands the answer is already there. */
      routes_to: (outcome === "FIRE") ? COME_BACK : null,
      enabled: !!CB_GATE_CONFIG.enabled,

      /* TRUE only when the switch is on AND the gate is determined AND it
         fires. This is the single boolean a renderer acts on; nothing should
         re-derive the conjunction for itself. */
      withholds_quote: !!CB_GATE_CONFIG.enabled && determined && outcome === "FIRE"
    };
  }

  return { assess: assess, COME_BACK: COME_BACK, OUTCOMES: OUTCOMES };
})();


/* ===========================================================================
   CB_BOOKING — the call-booking component.  PHASE 67.

   Absent from both journey documents. Specified as one component reachable from
   three points, and the third is the one everybody forgets.

   A GATED EXIT IS THE HIGHEST-VALUE PLACE TO OFFER A CALL. A client who has just
   been told they probably have no claim is the client most worth talking to:
   the gate may be wrong on their facts, and the reasoned-negative report is a
   product we already have. A funnel that offers a call only to people who are
   already succeeding is offering it to the people who need it least.
   =========================================================================== */
var CB_BOOKING = (function(){

  /* -------------------------------------------------------------------------
     REBUILT 3 SEPTEMBER 2026 (PHASES 69–71). THREE CHANNELS, AND VIDEO IS GONE.

     Video had been the default. It was also quietly carrying a second job — the
     surveyor pack asks whether a video walkthrough can replace a site visit, and
     this was where that was going to live. DROPPING VIDEO DOES NOT ANSWER THAT
     QUESTION, IT REMOVES THE PLACE THE ANSWER WAS GOING TO LIVE. If the surveyor
     says yes, video returns as a POST-ENGAGEMENT SURVEY STEP against the
     surveyor's diary — a different screen, a different calendar, a different
     owner. Do not quietly re-add it here.

     AND THIS IS NO LONGER AN OFFER ALONGSIDE THE FUNNEL. It is the CLOSE of it.
     The engagement letter moved to the back office on 3 September, so this
     screen — not the letter — is where a visitor becomes a lead, and it is
     where the assessment and the estimate are persisted. Account creation now
     follows it and is skippable, so nothing may wait for an account.
     ------------------------------------------------------------------------- */
  var CHANNELS = [
    { id:"phone", label:"Telephone", primary:true, booksASlot:true,
      capture:"phone",
      note:"the only channel that books a specific moment — it expands into a date and time picker" },
    { id:"sms_whatsapp", label:"Text message / WhatsApp", primary:false,
      capture:"phone",
      variants:["sms","whatsapp"],
      processor:true,
      note:"ONE choice to the client and TWO processors to us — the variant is recorded. WhatsApp is a third-party processor holding client contact data and must appear in the published privacy notice and on the processor list BEFORE the option renders" },
    { id:"email", label:"Email", primary:false,
      capture:"email",
      note:"captures and finishes. No picker — an email exchange does not need a slot, and offering one implies a promptness we may not keep" }
  ];

  /* Consent is captured PER CHANNEL, never once globally. The client picked a
     route; the consent is for that route. A single blanket "we may contact you"
     tick reused across three channels is the thing that turns a requested
     callback into a marketing complaint. Marketing is a separate, unticked box
     and is never a condition of submitting. */
  var CONSENTS = [
    { id:"contact_consent",  required:true,  preTicked:false, marketing:false,
      note:"per channel. Performing a service at their request, not consent to market" },
    { id:"marketing_optin",  required:false, preTicked:false, marketing:true,
      note:"PECR. Separate, unticked, worded as marketing, never bundled with the line above" }
  ];

  /* The person is captured HERE, not in the assessment and not at account
     creation — nothing personal is asked until the client has been given a
     figure. */
  var IDENTITY_FIELDS = ["full_name", "job_role", "job_role_other", "business_name"];

  var ENTRY_POINTS = ["funnel_close", "after_refined_range", "gated_exit"];

  function offerAt(point, ctx){
    ctx = ctx || {};
    if(ENTRY_POINTS.indexOf(point) === -1)
      return { offer:false, why:"not a booking entry point" };

    if(point === "gated_exit"){
      return { offer:true, prominence:"primary", skippable:false,
               heading:"Before you go — it is worth fifteen minutes.",
               body:"We have stopped the flow because of one answer. That answer may not be the whole picture, and where it is, there is usually still something to say about the spend that came after it.",
               channels:CHANNELS, consents:CONSENTS, identity:IDENTITY_FIELDS };
    }

    if(point === "funnel_close"){
      return { offer:true, prominence:"primary", skippable:false,
               heading:"To find out what you are entitled to",
               body:"The figure above is a ceiling built from a handful of answers. Turning it into a number you can rely on takes a conversation — leave us your details and pick how you would like us to reach you.",
               channels:CHANNELS, consents:CONSENTS, identity:IDENTITY_FIELDS,
               /* The lead is written HERE. Account creation is the next screen
                  and it is skippable, so a caller that defers persistence to it
                  loses the client entirely. */
               persistsLead:true, persistsAssessment:true, persistsEstimate:true };
    }

    return { offer:true, prominence:"primary", skippable:true,
             heading:"Talk it through with someone.",
             body:"A short call, and you will know whether this is worth taking further.",
             channels:CHANNELS, consents:CONSENTS, identity:IDENTITY_FIELDS };
  }

  /* Any channel flagged `processor` must be declared before it is switched on.
     Returning the list rather than a boolean so the caller has to look at it. */
  function processorChannels(){
    return CHANNELS.filter(function(c){ return c.processor; }).map(function(c){ return c.id; });
  }

  /* A channel whose processor is not yet declared MUST NOT RENDER. Building the
     option and documenting it afterwards is the wrong order, and it is the
     order everyone takes. */
  function renderableChannels(declaredProcessors){
    var declared = declaredProcessors || [];
    return CHANNELS.filter(function(c){
      return !c.processor || declared.indexOf(c.id) !== -1;
    });
  }

  /* Only the telephone books a moment. Everything else captures and finishes. */
  function booksASlot(channelId){
    var c = CHANNELS.filter(function(x){ return x.id === channelId; })[0];
    return !!(c && c.booksASlot);
  }

  return { CHANNELS:CHANNELS, CONSENTS:CONSENTS, IDENTITY_FIELDS:IDENTITY_FIELDS,
           ENTRY_POINTS:ENTRY_POINTS, offerAt:offerAt,
           processorChannels:processorChannels,
           renderableChannels:renderableChannels, booksASlot:booksASlot };
})();


/* ===========================================================================
   CB_INPUTS — THE ENGINE CHECKS WHAT IT IS GIVEN.  PHASE 159a-series, Phase 159b,
   9 October 2026, from the stress test of that day (E7, E8).

   runEngine is called by the question flow AND directly — the back end's engaged
   page and its profit comparison hand it a session nobody walked through the
   questions. So the checks the flow makes cannot live only in the flow:

     clean(s)  every money figure a finite number of pounds, never negative,
               never text; every share (a "_fraction") between 0 and 1. A figure
               that is not one is taken as NOT GIVEN — never as 0 or as a limit
               (N4) — and a share above 100% is read as 100%, the cautious end.
     run(s,f)  runs one sector's engine on the cleaned session, then applies the
               three reasoned negatives the flow's gates apply, so a direct
               caller gets the same answer the flow would give:
                 · no UK tax to reduce (is_taxpayer / is_uk_taxpayer "no", or a
                   charity) — the tax saving and the cash are nil; the spend
                   that qualifies is still shown, because it is a fact about the
                   building, not about the client;
                 · these fixtures already claimed by the client (prior_claim_self)
                   — nothing is left to claim on them: the spend, the saving and
                   the cash are nil.
               Each says why, and each makes the outcome a referral.
   =========================================================================== */
var CB_INPUTS = (function(){
  var MONEY = ["base_amount","earlier_disposal_value","transaction_tax_amount","election_amount","grant_amount","landlord_contrib_amount"];
  function cleanMoney(s, k, notes){
    if(!(k in s)) return;
    var v = s[k];
    if(v === null || v === undefined) return;
    if(typeof v !== "number" || !isFinite(v) || v < 0){ delete s[k]; notes.push("a figure given for " + k.replace(/_/g," ") + " was not a usable amount, so it has been treated as not given"); }
  }
  function clean(s){
    if(!s || typeof s !== "object") return [];
    var notes = [];
    MONEY.forEach(function(k){ cleanMoney(s, k, notes); });
    Object.keys(s).forEach(function(k){
      if(!/_fraction$/.test(k)) return;
      var v = s[k];
      if(v === null || v === undefined) return;
      if(typeof v !== "number" || !isFinite(v)){ delete s[k]; return; }
      if(v < 0) s[k] = 0;
      else if(v > 1) s[k] = 1;
    });
    if(!Array.isArray(s.trigger)) s.trigger = [];
    if(!Array.isArray(s.flags)) s.flags = [];
    if(!Array.isArray(s.assumptions)) s.assumptions = [];
    return notes;
  }
  function noTax(s){
    return s.is_taxpayer === "no" || s.is_uk_taxpayer === "no" || s.charity === true ||
           s.claimant_type === "charity" || s.claimant_raw === "charity";
  }
  var NO_TAX_WORDS = "the business that would claim pays no UK income tax or corporation tax (or is a charity), so there is no bill for these allowances to reduce — the tax saving and the cash are nil. The spend that qualifies is shown because it belongs to the building, and matters if the building is sold";
  var CLAIMED_WORDS = "you told us these fixtures have already been claimed on. The same spend cannot be claimed twice, so nothing is left to claim on it — an adviser will check what was claimed and whether any of it was missed";
  function zero(r, keys){
    keys.forEach(function(k){ if(Array.isArray(r[k])) r[k] = r[k].map(function(x){ return typeof x === "number" ? 0 : x; }); });
  }
  /* PHASE 159c (E4). One amount, several events: the purchase where one is ticked, else the band with the lowest
     midpoint. The amount is the price on a purchase, and the s.187A reading runs on it; the works need their own cost. */
  function cautiousTrigger(triggers, bands, mid){
    if(triggers.indexOf("purchase") >= 0) return "purchase";
    var dom = triggers[0];
    triggers.forEach(function(t){ if(bands[t] && mid.apply(null, bands[t]) < mid.apply(null, bands[dom])) dom = t; });
    return dom;
  }
  function severalEventsWords(dom){
    return dom === "purchase"
      ? "more than one event ticked with one amount \u2014 the amount is read as the purchase price, on the purchase band. Work done since is priced on its own cost once we have it"
      : "more than one event ticked with one amount \u2014 the amount cannot be split between them, so the lower band (" + dom.replace("_","/") + ") is applied to it. Each piece of work is priced on its own cost once we have it";
  }

  /* PHASE 159c (E1, E4) — EACH EVENT ON ITS OWN BAND. A session may carry `events`: what happened to the building, in
     order, each with its own type and cost — a purchase, then a refit, say. Where two or more of them have a cost, the
     sector's engine is run ONCE PER EVENT on a copy of the session (that event's cost as the amount, that event as the
     only trigger), and the results are added: the purchase on the purchase band with the s.187A reading on the price,
     each piece of work on its own band on its own cost. A purchase's seller and election facts reach only the purchase,
     because every sector engine reads them only when its trigger is a purchase. An event with no cost, a repair
     ("cosmetic") or an unknown kind is not priced and is named. */
  var EVENT_TRIGGER = { purchase:"purchase", new_build:"new_build", extension:"new_build", refurb:"refurb",
                        fit_out:"fitout", fitout:"fitout", conversion:"refurb" };
  var EVENT_NAME = { purchase:"the purchase", new_build:"the new build", extension:"the extension", refurb:"the refurbishment",
                     fit_out:"the fit-out", fitout:"the fit-out", conversion:"the conversion", cosmetic:"the redecoration or repairs", other:"the other work" };
  function costed(e){ return !!e && typeof e.cost === "number" && isFinite(e.cost) && e.cost > 0 && Object.prototype.hasOwnProperty.call(EVENT_TRIGGER, e.type); }
  function addPair(a, b){
    if(!Array.isArray(a) || !Array.isArray(b)) return null;
    return a.map(function(x, i){ return (typeof x === "number" && typeof b[i] === "number") ? x + b[i] : null; });
  }
  function gbp(n){ return "\u00a3" + Math.round(n).toLocaleString("en-GB"); }
  function byEvent(s, engine){
    var evs = s.events.filter(costed);
    var skipped = s.events.filter(function(e){ return !costed(e); });
    var runs = evs.map(function(e){
      var c = JSON.parse(JSON.stringify(s));
      delete c.events;
      c.base_amount = e.cost;
      c.trigger = [EVENT_TRIGGER[e.type]];
      c.flags = []; c.assumptions = [];
      return { e:e, r:run(c, engine), c:c };
    });
    var first = runs[0].r;
    var out = {};
    Object.keys(first).forEach(function(k){ out[k] = first[k]; });
    out.QE = runs.reduce(function(a, x){ return a === undefined ? x.r.QE : addPair(a, x.r.QE); }, undefined);
    out.TS = runs.reduce(function(a, x){ return a === undefined ? x.r.TS : addPair(a, x.r.TS); }, undefined);
    out.cash = runs.every(function(x){ return Array.isArray(x.r.cash); })
      ? runs.reduce(function(a, x){ return a === undefined ? x.r.cash : addPair(a, x.r.cash); }, undefined) : null;
    var routes = runs.map(function(x){ return x.r.cashRoute; });
    out.cashRoute = routes.every(function(r){ return r === routes[0]; }) ? routes[0] : null;
    out.cashBlocked = runs.some(function(x){ return !!x.r.cashBlocked; });
    var pools = runs.map(function(x){ return x.r.pool; });
    out.pool = pools.every(function(p){ return p && p.determined; })
      ? { basis:pools[0].basis, determined:true, flagCode:null,
          main:pools.reduce(function(a, p){ return a === undefined ? p.main : addPair(a, p.main); }, undefined),
          special:pools.reduce(function(a, p){ return a === undefined ? p.special : addPair(a, p.special); }, undefined) }
      : (pools.filter(function(p){ return !p || !p.determined; })[0] || null);
    var flags = [];
    runs.forEach(function(x){ (x.r.flags || []).forEach(function(f){ if(flags.indexOf(f) < 0) flags.push(f); }); });
    out.flags = flags;
    var A = ["priced event by event \u2014 " + runs.map(function(x){ return EVENT_NAME[x.e.type] + " (" + gbp(x.e.cost) + ")"; }).join(", ") +
             " \u2014 each on its own band and its own cost, and the results added"];
    runs.forEach(function(x){
      A.push("for " + EVENT_NAME[x.e.type] + ": qualifying spend " + gbp(x.r.QE[0]) + " to " + gbp(x.r.QE[1]));
      (x.r.assumptions || []).forEach(function(a){ if(A.indexOf(a) < 0) A.push(a); });
    });
    skipped.forEach(function(e){
      var what = (e && EVENT_NAME[e.type]) || "one event";
      A.push(what + " is not priced here: " + (e && (e.type === "cosmetic")
        ? "redecoration and repairs usually come off the tax bill as a repair, which is a different claim from this one"
        : e && Object.prototype.hasOwnProperty.call(EVENT_TRIGGER, e.type) ? "we do not have its cost yet" : "we need to know what kind of work it was"));
    });
    out.assumptions = A;
    out.outcome = runs.some(function(x){ return x.r.outcome === "referral"; }) ? "referral" : first.outcome;
    out.lrr = runs.some(function(x){ return !!x.r.lrr; });
    out.grant = runs.some(function(x){ return !!x.r.grant; });
    out.events = runs.map(function(x){ return { type:x.e.type, cost:x.e.cost, date:x.e.date || null, QE:x.r.QE, TS:x.r.TS, outcome:x.r.outcome }; });
    if(Array.isArray(s.flags)) flags.forEach(function(f){ if(s.flags.indexOf(f) < 0) s.flags.push(f); });
    return out;
  }

  function run(s, engine){
    if(s && typeof s === "object" && Array.isArray(s.events) && s.events.filter(costed).length >= 2) return byEvent(s, engine);
    var notes = clean(s);
    var r = engine(s);
    if(!r || typeof r !== "object") return r;
    if(notes.length) r.assumptions = notes.concat(r.assumptions || []);
    if(s.prior_claim_self === true){
      zero(r, ["QE","TS","cash"]);
      r.assumptions = (r.assumptions || []).concat([CLAIMED_WORDS]);
      r.flags = (r.flags || []).concat(["FIXTURES ALREADY CLAIMED (E7) — the client's own earlier claim on these fixtures leaves nothing to claim on the same spend. A reasoned negative unless the adviser finds spend that was missed."]);
      r.outcome = "referral";
    } else if(noTax(s)){
      zero(r, ["TS","cash"]);
      r.assumptions = (r.assumptions || []).concat([NO_TAX_WORDS]);
      r.flags = (r.flags || []).concat(["NO UK TAX TO REDUCE (E7) — a non-taxpayer or a charity: no tax saving. A reasoned negative for the allowances."]);
      r.outcome = "referral";
    }
    return r;
  }
  return { clean:clean, run:run, noTax:noTax, MONEY:MONEY, cautiousTrigger:cautiousTrigger, severalEventsWords:severalEventsWords,
           EVENT_TRIGGER:EVENT_TRIGGER, EVENT_NAME:EVENT_NAME, costed:costed };
})();


/* ===========================================================================
   CB_BAND — the sector yield bands, in ONE place.  PHASE 72.

   Each of the five sector engines carries its own YIELD_BAND constant, and the
   condensed front door needs the same numbers to size its figure. Copying them
   into the funnel would create a second source of truth for the only number the
   client actually sees, and the two would drift — quietly, in the half of the
   system nobody re-reads.

   So the funnel reads THIS, and the harness asserts that every sector IIFE's own
   YIELD_BAND still matches it. The assertion is the point: it fails the day
   somebody tunes a band inside an engine and forgets the front door.

   These are ASSESSED bands — Caprebate's own reading of typical fixture density
   per sector — not independently calibrated. That qualifier travels with every
   figure they produce.
   =========================================================================== */
var CB_BAND = (function(){

  /* PHASE 159b (E11), BUILT AND SWITCHED ON, for the tax adviser to confirm: a care home's NEW BUILD band was below its
     PURCHASE band at the top (35% against 40%), though a new build's fixtures are newer and at least as dense. With
     the switch on, its top is the purchase top, 40%. Off: 35%, as before. Every sector engine reads its band here. */
  var SWITCHES = { sl_band_by_trigger: false, care_home_new_build_top_at_purchase: true };
  var BANDS = {
    care_homes:       { purchase:[0.20,0.40], new_build:[0.25,(SWITCHES.care_home_new_build_top_at_purchase ? 0.40 : 0.35)], refurb_fitout:[0.60,0.90] },
    dental:           { purchase:[0.15,0.30], new_build:[0.30,0.40], refurb_fitout:[0.50,0.90] },
    supported_living: { purchase:[0.10,0.25], new_build:[0.10,0.25], refurb_fitout:[0.10,0.25] },
    gp:               { purchase:[0.15,0.30], new_build:[0.30,0.40], refurb_fitout:[0.40,0.70] },
    private_hospital: { purchase:[0.25,0.45], new_build:[0.35,0.45], refurb_fitout:[0.50,0.85] }
  };

  /* PHASE 159b (E2): supported living is sized on its COMMON PARTS only — a quarter of the scheme at most (E-1/E-2;
     CA11520; CA23060) — and then the band. The sector engine applied the quarter and the front door did not, so the
     client was shown four times the engine's figure. One number, read by both. */
  var SL_COMMON_PARTS = 0.25;

  /* The front door's four triggers collapse onto the engines' three band keys.
     A refurbishment and a fit-out share a band; they do not share a method.
     PHASE 159b (E11): an EXTENSION is new space, built — the new-build band, not the refurbishment one. */
  function bandKey(trigger){
    if(trigger === "purchase")  return "purchase";
    if(trigger === "new_build" || trigger === "extension") return "new_build";
    if(trigger === "refurb" || trigger === "fit_out" || trigger === "conversion") return "refurb_fitout";   // PHASE 159c: a conversion is building work
    return null;
  }

  function bandFor(sector, trigger){
    var k = bandKey(trigger);
    if(!k || !BANDS[sector]) return null;
    return BANDS[sector][k] || null;
  }

  /* Returns BOTH bounds. The screen displays the upper one as an "up to"
     ceiling; the stored run keeps the range, because a stored ceiling cannot be
     explained later or replayed after a CTA switch moves. */
  /* PHASE 159b (E18): worked in basis points so a half pound rounds as a person would (£650 at 35% is £228, not
     £227); supported living through its common parts (E2); (E17) a ceiling under £1 is no figure at all. */
  function exact(spend, fraction){ return Math.round(spend * Math.round(fraction * 1000000) / 1000000 * 100) / 100; }
  function rangeFor(sector, trigger, spend){
    var b = bandFor(sector, trigger);
    if(!b || typeof spend !== "number" || !isFinite(spend) || !(spend > 0)) return null;
    var f = sector === "supported_living" ? SL_COMMON_PARTS : 1;
    var low = Math.round(exact(spend, b[0] * f)), high = Math.round(exact(spend, b[1] * f));
    if(!(high >= 1)) return null;
    return { low: low, high: high, band:b, common_parts: sector === "supported_living" ? SL_COMMON_PARTS : null };
  }

  /* PHASE 153e, 4 October 2026 (Word question 138, the surveyor's): supported living's range read for its own
     trigger, behind a switch that ships OFF. Today the calculation reads the refurbishment and fit-out band whatever
     the trigger; its three bands are identical (10% to 25%), so the switch changes no figure until the surveyor sets
     separate ranges from finished claims (the back end's src/modules/assessment/sector-ranges.ts proposes them). A trigger list with
     more than one trigger takes the band with the LOWEST ceiling (never the one that relieves); no trigger: none. */
  function slBandKey(t){
    if(t === "purchase") return "purchase";
    if(t === "new_build" || t === "extension") return "new_build";
    if(t === "conversion" || t === "fitout" || t === "fit_out" || t === "refurb") return "refurb_fitout";
    return null;
  }
  function slBand(triggers){
    var list = Array.isArray(triggers) ? triggers : (typeof triggers === "string" ? [triggers] : []);
    var best = null;
    for(var i = 0; i < list.length; i++){
      var k = slBandKey(list[i]);
      var b = k ? BANDS.supported_living[k] : null;
      if(b && (best === null || b[1] < best[1])) best = b;
    }
    return best;
  }

  return { BANDS:BANDS, bandKey:bandKey, bandFor:bandFor, rangeFor:rangeFor, SWITCHES:SWITCHES, slBandKey:slBandKey, slBand:slBand,
           SL_COMMON_PARTS:SL_COMMON_PARTS, exact:exact };
})();


/* ===========================================================================
   CB_FUNNEL — the condensed front door, WIRED IN.  PHASE 72.

   WHAT THIS REPLACES, AND WHY IT IS THE WHOLE POINT.

   Until now the assessment opened on a sector picker and then ran that sector's
   full engine at the client. A GP surgery met SEVENTEEN questions before seeing
   a number, out of fifty-two defined. That is a diligence questionnaire wearing
   a funnel's clothes, and the drop-off is in the middle of it.

   This module is the funnel: SIX SCREENS TO A FIGURE, for a client with one
   property. Everything the sector engines ask is still asked — LATER, of a
   client who has agreed to work with us, which is Stage 2. Nothing has been
   deleted; it has been MOVED to the side of the conversation where it belongs.

   THREE THINGS IT DELEGATES RATHER THAN REIMPLEMENTS, because a second
   implementation of any of them is how this corpus produces drift:
     · every gate and branch rule  -> CB_FRONTDOOR
     · the sector yield bands      -> CB_BAND
     · the contact channels and consents -> CB_BOOKING

   AND ONE THING IT DOES NOT DO. It fires no external call of any kind. The
   register derivation layer is switched off and stays off; every question it
   would have retired is still asked here.
   =========================================================================== */
var CB_FUNNEL = (function(){

  /* The six screens before the figure. This list IS the promise — if it grows,
     the condensation has been lost, and the harness asserts its length. */
  var SCREENS = ["Q1","Q1a","Q1b","Q1c","Q2","Q3"];

  var SECTOR_LABEL = {
    care_homes:"Care home", dental:"Dental practice",
    supported_living:"Supported living", gp:"GP / primary care",
    private_hospital:"Private hospital or clinic"
  };

  var TRIGGER_LABEL = {
    purchase:"I bought the property",
    new_build:"We built it — new build",
    refurb:"We refurbished a property we already owned",
    extension:"We extended a property we already owned (added new space)",
    fit_out:"We fitted out a property we lease"
  };

  var ENTITY_LABEL = {
    ltd:"Limited company", llp:"LLP", partnership:"Partnership",
    sole_trader:"Sole trader", unsure:"Not sure"
  };

  var ROLES = [
    ["owner_director","Owner / director"], ["partner_llp","Partner or LLP member"],
    ["sole_trader","Sole trader"], ["trustee","Trustee"],
    ["fd_cfo","Finance director / CFO"], ["controller","Financial controller or bookkeeper"],
    ["practice_manager","Practice manager"], ["registered_manager","Registered manager"],
    ["nominated_individual","Nominated individual"], ["ops_estates","Operations or estates manager"],
    ["company_secretary","Company secretary"], ["external_accountant","External accountant or adviser"],
    ["other","Something else"]
  ];

  function blankProperty(){
    return { address:null, sector:null, entity_type:null, trigger:null,
             spend:null, spend_unknown:false, date:null, date_unknown:false,
             lease_start_year:null,
             works:null, works_type:null, works_spend:null, works_spend_unknown:false,
             works_year:null, works_year_unknown:false, events:[] };
  }

  /* ---------------------------------------------------------------------------
     PHASE 159c, 9 October 2026 — EVENTS, NOT ONE TRIGGER (the stress test's E1; Lakhbir: "that's a design gap - this
     is needed"). A building is bought, then refitted; built, then extended. Each is its own spend, with its own date
     and its own band (CAA 2001 ss.11, 58), and works after a purchase are often worth more than the purchase.

     eventsOf(p) is every event on a property, in order. The FIRST is how the client came to have the building — the
     property's own trigger, spend and date, which every older reader still reads. The rest are the work done since:
     p.events, after its first entry (an entry with first:true is the first event's mirror and is not read again);
     or, on a draft from before this phase, the one works answer (works, works_type, works_spend, works_year).
     Each event: { type, cost, cost_unknown, date, date_unknown, vat, first }. `vat` is carried, not yet read: what
     a VAT-inclusive cost does to the figure is Phase 159i's.
     --------------------------------------------------------------------------- */
  var EVENT_LABEL = {
    purchase:"Bought it", new_build:"Built it (new build)", extension:"Extended it (added new space)",
    refurb:"Refurbished or refitted it", fit_out:"Fitted out a building we lease", conversion:"Converted it to a new use",
    cosmetic:"Redecoration or repairs", other:"Something else"
  };
  var LATER_TYPES = ["refurb","extension","fit_out","conversion","new_build","cosmetic","other"];
  var OLD_WORKS_TYPE = { full:"refurb", extension:"extension", cosmetic:"cosmetic", other:"other" };
  function firstEvent(p){
    return { type:p.trigger || null, cost:(typeof p.spend === "number" ? p.spend : null), cost_unknown:p.spend_unknown === true,
             date:(typeof p.date === "string" ? p.date : null), date_unknown:p.date_unknown === true, vat:null, first:true };
  }
  function laterEvents(p){
    if(Array.isArray(p.events)) return p.events.filter(function(e){ return e && typeof e === "object" && e.first !== true; });
    if(p.works === "yes") return [{ type:OLD_WORKS_TYPE[p.works_type] || null,
      cost:(typeof p.works_spend === "number" ? p.works_spend : null), cost_unknown:p.works_spend_unknown === true,
      date:(typeof p.works_year === "string" ? p.works_year : null), date_unknown:p.works_year_unknown === true, vat:null }];
    return [];
  }
  function eventsOf(p){ return p ? [firstEvent(p)].concat(laterEvents(p)) : []; }

  function blankState(){
    return {
      own_prior_claim:null, previous_owner_claimed:null,
      is_uk_taxpayer:null, current_year_position:null,
      trigger_default:null,
      properties:[ blankProperty() ],
      contact:{ full_name:null, job_role:null, job_role_other:null,
                business_name:null, channel:null, sms_variant:null,
                contact_value:null, contact_consent:false, marketing_optin:false,
                slot_date:null, slot_time:null },
      account:{ created:false, skipped:false, email:null }
    };
  }

  /* ---------------------------------------------------------------------------
     THE FIGURE.

     Per property, then combined — and the breakdown is returned WITH the total
     rather than left for the caller to remember, because summing ceilings is
     the weakest number in this funnel and the breakdown is the only thing
     holding it honest.

     A property whose spend is unknown produces NO ceiling. It is not dropped
     silently and it is not given a default: it comes back marked, to be named
     on its own line. An unknown routes to capture, never to a guess.
     --------------------------------------------------------------------------- */
  /* ---------------------------------------------------------------------------
     PHASE 159b, 9 October 2026 — THE ANSWERS THAT CUT THE FIGURE NOW REACH IT (the stress test's E5, E6, E10, E12).

     Each is a reason this property gets NO "up to" figure from us, said in words, so a person sizes it instead —
     never the full ceiling on an answer that says the ceiling cannot be had. OUR READING, put to the tax adviser:
       · the client says these fixtures have ALREADY been claimed on: the same spend is not claimed twice (E5);
       · a PURCHASE where the client says the seller did NOT claim, unless the purchase is known to be before April
         2014: from then a seller who could have claimed and never pooled leaves the buyer nothing on the fixtures
         (s.187A, the pooling requirement). Before April 2014 the ceiling stands; a date not known, or one that
         could fall either side, is not known to be before, so a person checks (E6; N4);
       · ANY SPEND known to be before April 2008 — a purchase as well as works, because it is the client's own spend
         that is dated: most of a building's wiring, lighting and water systems became claimable only then (integral
         features), so the band is wrong for it (E12);
       · a date in the future (E12), or a spend above PLAUSIBLE_MAX (E10).
     A date is a month and year ("06/2021") or a year ("2021"); a year is the whole year, never 1 January (E13).
     The April 2018 structures and buildings allowance and the April 2023 full expensing change WHICH RELIEF a
     spend gets and when, not how much of it qualifies as plant, so they do not move this ceiling.
     --------------------------------------------------------------------------- */
  var PLAUSIBLE_MAX = 100000000;
  function monthRange(d){
    if(typeof d !== "string") return null;
    var t = d.trim(), m;
    if((m = /^(0?[1-9]|1[0-2])\/((?:19|20)\d{2})$/.exec(t))){ var k = m[2] + "-" + ("0" + m[1]).slice(-2); return [k, k]; }
    if((m = /^((?:19|20)\d{2})$/.exec(t))) return [m[1] + "-01", m[1] + "-12"];
    if((m = /^((?:19|20)\d{2})-(\d{2})(?:-\d{2})?$/.exec(t))){ var k2 = m[1] + "-" + m[2]; return [k2, k2]; }
    return null;
  }
  function thisMonth(state){
    var n = state && state.__now ? new Date(state.__now) : new Date();
    if(isNaN(n.getTime())) n = new Date();
    return n.getUTCFullYear() + "-" + ("0" + (n.getUTCMonth() + 1)).slice(-2);
  }
  /* PHASE 159c: each cut reads ONE EVENT — its own cost, its own date, and the seller only on the purchase. The client's
     own earlier claim on the building's fixtures stops every event on it: it is asked of the building. */
  function cutFor(p, state, ev){
    var e = ev || firstEvent(p);
    var prior = (p.own_prior_claim !== undefined && p.own_prior_claim !== null) ? p.own_prior_claim : state.own_prior_claim;
    var seller = (p.previous_owner_claimed !== undefined && p.previous_owner_claimed !== null) ? p.previous_owner_claimed : state.previous_owner_claimed;
    var r = monthRange(e.date);
    if(typeof e.cost === "number" && e.cost > PLAUSIBLE_MAX)
      return "this spend is larger than we size here, so an adviser will size it with you";
    if(r && r[0] > thisMonth(state))
      return "the date you gave is in the future, so we cannot size this one yet";
    if(prior === "yes")
      return "you told us its fixtures have already been claimed on. The same spend cannot be claimed twice, so an adviser will check what was claimed before we give a figure";
    if(e.type === "purchase" && seller === "no" && !(r && r[1] < "2014-04"))
      return "you told us the seller did not claim. Since April 2014, if the seller could have claimed and did not, the buyer usually cannot claim the fixtures either. An adviser will check the seller's position before we give a figure";
    if(r && r[1] < "2008-04")
      return "this was before April 2008, when the rules on wiring, lighting and water systems were different, so an adviser will size it with you";
    return null;
  }

  /* PHASE 159c: one event's figure, or why it has none. */
  function eventFigure(p, state, e){
    var out = { type:e.type, cost:e.cost, date:e.date, first:e.first === true, ceiling:null, low:null, high:null, why:null, referral:false };
    if(e.type === "cosmetic"){ out.why = "redecoration and repairs usually come off your tax bill as a repair. That is often better for you, but it is a different claim from this one"; return out; }
    if(e.type === "other" || !e.type){ out.why = "we need to know what kind of work this was"; out.referral = true; return out; }
    if(e.cost_unknown || typeof e.cost !== "number" || !isFinite(e.cost) || !(e.cost > 0)){ out.why = "we need a rough figure for this one"; out.incomplete = true; return out; }
    var cut = cutFor(p, state, e);
    if(cut){ out.why = cut; out.referral = true; return out; }
    var r = CB_BAND.rangeFor(p.sector, e.type, e.cost);
    if(!r){ out.why = "we could not size this one from what was given"; out.incomplete = true; return out; }
    out.ceiling = r.high; out.low = r.low; out.high = r.high;
    return out;
  }

  function figure(state){
    var parts = (state.properties || []).map(function(p){
      /* PHASE 159c (E1): EVERY EVENT ON ITS OWN BAND, AND THE BUILDING'S CEILING IS THE SUM. A purchase on the purchase
         band, a refit on the refurbishment band on the refit's own cost. An event that cannot be sized is named on the
         building and leaves the others standing; a building with none sized has no figure, as before. */
      var events = eventsOf(p).map(function(e){ return eventFigure(p, state, e); });
      var priced = events.filter(function(e){ return typeof e.ceiling === "number"; });
      if(!priced.length){
        var lead = events[0];
        var row = { address:p.address, sector:p.sector, ceiling:null, incomplete:true, why:lead.why, events:events };
        if(lead.referral) row.referral = true;
        return row;
      }
      var high = priced.reduce(function(a, e){ return a + e.high; }, 0);
      var low = priced.reduce(function(a, e){ return a + e.low; }, 0);
      return { address:p.address, sector:p.sector, ceiling:high, low:low, high:high, events:events };
    });

    var c = CB_FRONTDOOR.combineCeilings(parts);
    c.incompleteProperties = parts.filter(function(p){ return p.incomplete; });
    c.condition = CB_FRONTDOOR.gateQ1b(state).condition || null;
    return c;
  }

  /* The assumptions list travels with the figure on every render. With the range
     collapsed to a single "up to" number this is the only guard left on it, so
     it is built here rather than assembled by whoever draws the screen. */
  function assumptions(state){
    var a = [
      /* PHASE 159b (item 8): it is still the top of a range for what you told us, but research no longer only moves it
         down: works done after a purchase, and the surveyor's measured costs, can add to it. */
      "This is a ceiling, not a forecast — the top of a range for what you have told us. Checking the records can move it down; work you have done since, measured by the surveyor, can add to it.",
      "It is sized by a sector yield band that is assessed, not independently calibrated.",
      "It is based only on what you have told us. No registers have been checked.",
      "Capital allowances are income or corporation tax relief — not capital gains tax."
    ];
    var cond = CB_FRONTDOOR.gateQ1b(state).condition;
    if(cond) a.unshift(cond);
    if(state.own_prior_claim === "not sure")
      a.push("You have told us a claim may already have been made on these fixtures. That does not stop the assessment, but an adviser will go through it with you before any figure is relied on.");
    /* PHASE 159b (E19): a business making a loss still has the allowances; they come as a bigger loss to carry. */
    if(state.current_year_position === "loss" || state.current_year_position === "breakeven" || state.current_year_position === "unsure")
      a.push("If the business is not making a profit, the relief does not cut this year's tax. It makes a loss, which can usually be set against other profits or carried to later years.");
    var f = figure(state);
    if(f.count > 1)
      a.push("Where more than one property is included, the headline adds the top of each property's range together. Each property is its own claim and each is assessed separately.");
    /* PHASE 159c: a building with more than one spend is sized spend by spend. */
    if((f.breakdown || []).some(function(r){ return (r.events || []).filter(function(e){ return typeof e.ceiling === "number"; }).length > 1; }))
      a.push("Where a building had more than one spend, such as a purchase and then a refit, each is sized on its own band and the figures are added.");
    return a;
  }

  return { SCREENS:SCREENS, SECTOR_LABEL:SECTOR_LABEL, TRIGGER_LABEL:TRIGGER_LABEL,
           ENTITY_LABEL:ENTITY_LABEL, ROLES:ROLES,
           blankProperty:blankProperty, blankState:blankState,
           figure:figure, assumptions:assumptions, cutFor:cutFor, monthRange:monthRange, PLAUSIBLE_MAX:PLAUSIBLE_MAX,
           eventsOf:eventsOf, EVENT_LABEL:EVENT_LABEL, LATER_TYPES:LATER_TYPES, eventFigure:eventFigure };
})();



/* @@CAPREBATE-PAGE-CLOSE@@ */

module.exports = {
  CB_PLANT: CB_PLANT,
  CB_CTA: CB_CTA,
  CB_CTAQ: CB_CTAQ,
  CB_POOL: CB_POOL,
  CB_S25: CB_S25,
  CB_S33B: CB_S33B,
  CB_ELECTION: CB_ELECTION,
  CB_JURIS: CB_JURIS,
  CB_ACQ: CB_ACQ,
  CB_RATES: CB_RATES,
  CB_TAXPOS: CB_TAXPOS,
  CB_CASH: CB_CASH,
  CB_S187A: CB_S187A,
  CB_REGISTRY: CB_REGISTRY,
  CB_FRONTDOOR: CB_FRONTDOOR,
  CB_FEE: CB_FEE,
  CB_FEEGUARD: CB_FEEGUARD,
  CB_BENEFIT: CB_BENEFIT,
  CB_GATE_CONFIG: CB_GATE_CONFIG,
  CB_GATE: CB_GATE,
  CB_BOOKING: CB_BOOKING,
  CB_INPUTS: CB_INPUTS,
  CB_BAND: CB_BAND,
  CB_FUNNEL: CB_FUNNEL
};
