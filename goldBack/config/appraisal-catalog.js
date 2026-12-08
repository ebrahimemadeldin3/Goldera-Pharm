// Single source of truth for the "Performance Appraisal Review" paper form.
// The frontend mirrors this file (goldFront/features/appraisal/lib/catalog.ts).
// Wording changes only need a CATALOG_VERSION bump, never a migration:
// scores live in the existing Appraisal columns named by `key`.
export const CATALOG_VERSION = 1;

export const APPRAISAL_BANDS = Object.freeze([
  {
    code: "O",
    label: "Outstanding",
    min: 90,
    max: 100,
    definition:
      "Performance is exceptional in all areas and is recognizable as being far superior to others.",
  },
  {
    code: "V",
    label: "Very Good",
    min: 80,
    max: 89,
    definition:
      "Results clearly exceed most position requirements. Performance is of high quality and is achieved on a consistent basis.",
  },
  {
    code: "G",
    label: "Good",
    min: 70,
    max: 79,
    definition:
      "Competent and dependable level of performance. Meets performance standards of the job.",
  },
  {
    code: "I",
    label: "Improvement needed",
    min: 60,
    max: 69,
    definition:
      "Performance is deficient in certain areas. Improvement is necessary.",
  },
  {
    code: "U",
    label: "Unsatisfactory",
    min: 0,
    max: 59,
    definition:
      "Results are generally unacceptable and require immediate improvement.",
  },
]);

export const APPRAISAL_CATEGORIES = Object.freeze([
  {
    id: "job-related",
    number: 1,
    title: "Job Related Skills",
    criteria: [
      {
        key: "presentationSkills",
        label: "Presentation Skills",
        description:
          "The ability to speak/present effectively to critical internal/external audiences/meetings to influence their opinions.",
      },
      {
        key: "sellingSkills",
        label: "Selling Skills",
        description:
          "The ability to demonstrate the process of selling skills to all profiles of customers and organizations. Understands the dynamics of selling to key accounts with multiple decision makers. Call structure and precall preparation.",
      },
      {
        key: "reporting",
        label: "Reporting",
        description:
          "The ability to clearly communicate content and analysis of reports. Is able to analyze available reports and data.",
      },
    ],
  },
  {
    id: "job-knowledge",
    number: 2,
    title: "Job Knowledge Skills",
    criteria: [
      {
        key: "productInformation",
        label: "Product Information",
        description:
          "Knows full lines of products, explains features and benefits. Works with other departments to maintain current product knowledge, possesses the proper medical information knowledge to facilitate his assignments.",
      },
      {
        key: "competitorsInformation",
        label: "Competitors Information",
        description:
          "Knows full lines of competitors' products, explains features and benefits. Understands competition to address related questions.",
      },
    ],
  },
  {
    id: "organizational",
    number: 3,
    title: "Organizational Skills",
    criteria: [
      {
        key: "organizationalValueAwareness",
        label: "Organization's Value and Policy Awareness",
        description:
          "Possesses the required knowledge of all the organization's values and policies while understanding them, and the extent he follows conduct rules, regulation and adherence to company policies.",
      },
      {
        key: "properUtilizationOfResources",
        label: "Proper Utilization of Resources",
        description:
          "The ability to use the available resources effectively and in the appropriate manner (materials, devices, equipment, tools, facilities, publications, etc).",
      },
    ],
  },
  {
    id: "interpersonal",
    number: 4,
    title: "Interpersonal Skills",
    criteria: [
      {
        key: "reliabilityAndCredibility",
        label: "Reliability and Credibility",
        description:
          "The extent to which the employee can be relied upon regarding task completion and follow up.",
      },
      {
        key: "independenceAndJudgment",
        label: "Independence and Judgment",
        description:
          "The extent to which the employee performs work with little or no supervision, with the ability to demonstrate proper judgment and decision making skills.",
      },
      {
        key: "teamSpirit",
        label: "Team Spirit",
        description:
          "The ability to facilitate inter-team collaboration through sharing of information, resources or learning. Offering help and advice when required.",
      },
      {
        key: "personalDrive",
        label: "Personal Drive",
        description:
          "The ability to recognize and act on issues that may impede opportunities that will facilitate his performance and the performance of his colleagues.",
      },
      {
        key: "creativityAndInitiative",
        label: "Creativity and Initiative",
        description:
          "The ability to propose new ideas, finding new and better ways of doing things and seeking out new assignments/additional duties.",
      },
      {
        // The key keeps its historical spelling (it is a database column);
        // only the label was corrected.
        key: "broadProspective",
        label: "Broad Perspective",
        description:
          "The ability to analyze current situations and forecast future needs to capitalize on trends and external knowledge while searching for signs of changes and opportunities early enough to inform/report to the manager.",
      },
      {
        key: "communicationSkills",
        label: "Communication Skills",
        description:
          "The ability to build good relationships internally and externally through good awareness of self and others, giving and receiving feedback, proper presentation and negotiation.",
      },
      {
        key: "planningAndOrganizing",
        label: "Planning and Organizing",
        description:
          "The ability to build a clear plan to implement the chosen strategies and activities for the Business Plan. Tracks progress on a regular basis using different internal reports and own assessment.",
      },
    ],
  },
  {
    id: "general",
    number: 5,
    title: "General Factors",
    criteria: [
      { key: "appearance", label: "Appearance", description: "" },
      { key: "attitude", label: "Attitude", description: "" },
      { key: "timing", label: "Timing", description: "" },
    ],
  },
]);

export const APPRAISAL_CRITERIA_KEYS = Object.freeze(
  APPRAISAL_CATEGORIES.flatMap((category) =>
    category.criteria.map((criterion) => criterion.key),
  ),
);

export const POTENTIAL_FOR_OTHER_POSITIONS = Object.freeze([
  "HIGHER",
  "LATERAL",
  "LOWER",
]);
export const POTENTIAL_PERIODS = Object.freeze([
  "IMMEDIATE",
  "ONE_TO_TWO_YEARS",
  "TWO_TO_FOUR_YEARS",
]);
export const CAREER_DEVELOPMENT_AREAS = Object.freeze([
  "MEDICAL",
  "DSM",
  "MARKETING",
  "OTHERS",
]);
// The paper form has a third, unlabeled grade option: add it here when known.
export const PROPOSED_GRADES = Object.freeze(["A", "B"]);

export const APPRAISAL_LIMITS = Object.freeze({
  criterionCommentMax: 1000,
  textMax: 4000, // summary, achievements, activities, goals
  shortTextMax: 200, // grade, line, region, manager name, "other" career area
  employeeCommentMax: 2000,
  scoreMin: 0,
  scoreMax: 100,
  firstQuarterYearsBack: 1, // current quarter back to Q1 of the previous year
});
