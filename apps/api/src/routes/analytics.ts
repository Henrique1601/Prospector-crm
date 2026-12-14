import { Router } from "express";
import { readStore } from "../store.js";
import {
  stages,
  type ApproachConversionStats,
  type CityConversionStats,
  type ConversionAnalytics,
  type Lead,
  type SegmentConversionStats
} from "../types.js";

export const analyticsRouter = Router();

analyticsRouter.get("/dashboard", async (_req, res) => {
  const { leads } = await readStore();
  const count = (stage: Lead["stage"]) => leads.filter((lead) => lead.stage === stage).length;
  const contacted = leads.filter((lead) => !["new", "analyzed"].includes(lead.stage)).length;
  const replies = leads.filter((lead) => ["replied", "meeting", "proposal", "won"].includes(lead.stage)).length;
  res.json({
    total: leads.length,
    highPriority: leads.filter((lead) => ["high", "urgent"].includes(lead.priority)).length,
    contacted,
    replies,
    won: count("won"),
    responseRate: contacted ? Math.round((replies / contacted) * 100) : 0,
    stages: Object.fromEntries(stages.map((item) => [item, count(item)]))
  });
});

function computeGroupStats(list: Lead[]) {
  const total = list.length;
  const contacted = list.filter((l) => !["new", "analyzed"].includes(l.stage)).length;
  const replies = list.filter((l) => ["replied", "meeting", "proposal", "won"].includes(l.stage)).length;
  const won = list.filter((l) => l.stage === "won").length;
  return {
    total,
    contacted,
    replies,
    won,
    responseRate: contacted > 0 ? Math.round((replies / contacted) * 100) : 0,
    winRate: total > 0 ? Math.round((won / total) * 100) : 0
  };
}

analyticsRouter.get("/analytics/conversion", async (_req, res) => {
  const { leads } = await readStore();
  const totalLeads = leads.length;
  const contactedLeads = leads.filter((l) => !["new", "analyzed"].includes(l.stage)).length;
  const repliesCount = leads.filter((l) => ["replied", "meeting", "proposal", "won"].includes(l.stage)).length;
  const proposalsCount = leads.filter((l) => ["proposal", "won"].includes(l.stage)).length;
  const wonCount = leads.filter((l) => l.stage === "won").length;
  const lostCount = leads.filter((l) => l.stage === "lost").length;

  const cityMap = new Map<string, Lead[]>();
  const segmentMap = new Map<string, Lead[]>();
  const approachMap = new Map<string, Lead[]>();

  for (const lead of leads) {
    const city = lead.city || "Outra";
    if (!cityMap.has(city)) cityMap.set(city, []);
    cityMap.get(city)!.push(lead);

    const segment = lead.segment || "Geral";
    if (!segmentMap.has(segment)) segmentMap.set(segment, []);
    segmentMap.get(segment)!.push(lead);

    if (!["new", "analyzed"].includes(lead.stage) || lead.lastApproachType) {
      const approach = lead.lastApproachType || "direct";
      if (!approachMap.has(approach)) approachMap.set(approach, []);
      approachMap.get(approach)!.push(lead);
    }
  }

  const cities: CityConversionStats[] = Array.from(cityMap.entries())
    .map(([city, list]) => ({ city, ...computeGroupStats(list) }))
    .sort((a, b) => b.total - a.total);

  const segments: SegmentConversionStats[] = Array.from(segmentMap.entries())
    .map(([segment, list]) => ({ segment, ...computeGroupStats(list) }))
    .sort((a, b) => b.total - a.total);

  const approachStats: ApproachConversionStats[] = Array.from(approachMap.entries())
    .map(([approach, list]) => {
      const total = list.length;
      const replies = list.filter((l) => ["replied", "meeting", "proposal", "won"].includes(l.stage)).length;
      const won = list.filter((l) => l.stage === "won").length;
      return {
        approach,
        total,
        replies,
        won,
        responseRate: total > 0 ? Math.round((replies / total) * 100) : 0
      };
    })
    .sort((a, b) => b.responseRate - a.responseRate || b.total - a.total);

  const analytics: ConversionAnalytics = {
    totalLeads,
    contactedLeads,
    repliesCount,
    proposalsCount,
    wonCount,
    lostCount,
    overallWinRate: totalLeads > 0 ? Math.round((wonCount / totalLeads) * 100) : 0,
    contactToReplyRate: contactedLeads > 0 ? Math.round((repliesCount / contactedLeads) * 100) : 0,
    replyToProposalRate: repliesCount > 0 ? Math.round((proposalsCount / repliesCount) * 100) : 0,
    proposalToWonRate: proposalsCount > 0 ? Math.round((wonCount / proposalsCount) * 100) : 0,
    cities,
    segments,
    approachStats
  };

  res.json(analytics);
});
