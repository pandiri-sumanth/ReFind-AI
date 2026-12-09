import type { AgentTimelineEvent, CaseRecord, NotificationRecord } from '../../shared/types.js';

export function buildDemoSeedData(): {
  cases: CaseRecord[];
  timeline: AgentTimelineEvent[];
  notifications: NotificationRecord[];
} {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  const cases: CaseRecord[] = [
    {
      id: 'case_demo_found_earbuds',
      caseCode: 'RF-FND-DEMO1',
      type: 'found',
      status: 'reported',
      title: 'Black wireless earbuds charging case',
      category: 'electronics',
      description:
        'Matte black wireless earbuds in charging case found near the Central Library study tables. Has a small scuff near the hinge.',
      color: 'Black',
      brand: 'Sony',
      locationText: 'Central Library, 2nd Floor Study Zone',
      areaHint: 'North Campus',
      incidentTimeText: 'About 3 hours ago',
      incidentTimestamp: hoursAgo(3),
      urgency: 'medium',
      isSuspectedTheft: false,
      institutionalTag: 'Campus Helpdesk Demo',
      images: [],
      privateEvidence: 'Serial sticker inside lid ends with 84B; right earbud has faint silver scratch.',
      ownerSessionId: 'demo_seed_finder',
      reporterLabel: 'Demo Finder (Synthetic)',
      isDemoSeed: true,
      createdAt: hoursAgo(3),
      updatedAt: hoursAgo(3),
    },
    {
      id: 'case_demo_found_wallet',
      caseCode: 'RF-FND-DEMO2',
      type: 'found',
      status: 'reported',
      title: 'Tan leather bi-fold wallet',
      category: 'wallet_ids',
      description:
        'Tan leather wallet found on the Metro Bus Route 42 seat. Contains transit smart card and a folded receipt.',
      color: 'Tan / Brown',
      brand: 'Fossil',
      locationText: 'Metro Bus Route 42 near Tech Park Stop',
      areaHint: 'Tech Park Corridor',
      incidentTimeText: 'Yesterday evening around 6:30 PM',
      incidentTimestamp: hoursAgo(19),
      urgency: 'high',
      isSuspectedTheft: false,
      images: [],
      privateEvidence: 'Metro smart card last 4 digits 9912; small blue coffee shop punch card inside.',
      ownerSessionId: 'demo_seed_finder',
      reporterLabel: 'Demo Finder (Synthetic)',
      isDemoSeed: true,
      createdAt: hoursAgo(18),
      updatedAt: hoursAgo(18),
    },
    {
      id: 'case_demo_lost_laptop_bag',
      caseCode: 'RF-LST-DEMO3',
      type: 'lost',
      status: 'investigating',
      title: 'Charcoal grey 15-inch backpack',
      category: 'bags',
      description:
        'Water-resistant charcoal backpack with orange zipper pull on front pocket. Had a notebook and USB-C charger inside.',
      color: 'Charcoal Grey',
      brand: 'Lenovo',
      locationText: 'Main Auditorium Canteen',
      areaHint: 'South Campus',
      incidentTimeText: 'Yesterday afternoon',
      incidentTimestamp: hoursAgo(22),
      urgency: 'high',
      isSuspectedTheft: false,
      images: [],
      privateEvidence: 'Name tag inside inner mesh pocket reads "A. Sharma"; orange paracord keychain on side loop.',
      ownerSessionId: 'demo_seed_loser',
      reporterLabel: 'Demo Guest (Synthetic)',
      isDemoSeed: true,
      createdAt: hoursAgo(21),
      updatedAt: hoursAgo(20),
    },
  ];

  const timeline: AgentTimelineEvent[] = [
    {
      id: 'evt_demo_1',
      caseId: 'case_demo_found_earbuds',
      agent: 'ReportingAgent',
      action: 'demo_seed_loaded',
      summary: 'Synthetic demo found item registered for local evaluation.',
      timestamp: hoursAgo(3),
    },
  ];

  return { cases, timeline, notifications: [] };
}
