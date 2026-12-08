// Mirror of goldBack/config/appraisal-catalog.js (Performance Appraisal paper form).
// Keep both files in sync; bump CATALOG_VERSION when wording changes.
export const CATALOG_VERSION = 1;

export type BandCode = "O" | "V" | "G" | "I" | "U";

export type AppraisalBand = {
  code: BandCode;
  label: string;
  min: number;
  max: number;
  definition: string;
};

export type CriterionDef = { key: string; label: string; description: string };

export type CategoryDef = {
  id: string;
  number: number;
  title: string;
  criteria: CriterionDef[];
};

export const APPRAISAL_BANDS: readonly AppraisalBand[] = [
  {
    "code": "O",
    "label": "Outstanding",
    "min": 90,
    "max": 100,
    "definition": "Performance is exceptional in all areas and is recognizable as being far superior to others."
  },
  {
    "code": "V",
    "label": "Very Good",
    "min": 80,
    "max": 89,
    "definition": "Results clearly exceed most position requirements. Performance is of high quality and is achieved on a consistent basis."
  },
  {
    "code": "G",
    "label": "Good",
    "min": 70,
    "max": 79,
    "definition": "Competent and dependable level of performance. Meets performance standards of the job."
  },
  {
    "code": "I",
    "label": "Improvement needed",
    "min": 60,
    "max": 69,
    "definition": "Performance is deficient in certain areas. Improvement is necessary."
  },
  {
    "code": "U",
    "label": "Unsatisfactory",
    "min": 0,
    "max": 59,
    "definition": "Results are generally unacceptable and require immediate improvement."
  }
];

export const APPRAISAL_CATEGORIES: readonly CategoryDef[] = [
  {
    "id": "job-related",
    "number": 1,
    "title": "Job Related Skills",
    "criteria": [
      {
        "key": "presentationSkills",
        "label": "Presentation Skills",
        "description": "The ability to speak/present effectively to critical internal/external audiences/meetings to influence their opinions."
      },
      {
        "key": "sellingSkills",
        "label": "Selling Skills",
        "description": "The ability to demonstrate the process of selling skills to all profiles of customers and organizations. Understands the dynamics of selling to key accounts with multiple decision makers. Call structure and precall preparation."
      },
      {
        "key": "reporting",
        "label": "Reporting",
        "description": "The ability to clearly communicate content and analysis of reports. Is able to analyze available reports and data."
      }
    ]
  },
  {
    "id": "job-knowledge",
    "number": 2,
    "title": "Job Knowledge Skills",
    "criteria": [
      {
        "key": "productInformation",
        "label": "Product Information",
        "description": "Knows full lines of products, explains features and benefits. Works with other departments to maintain current product knowledge, possesses the proper medical information knowledge to facilitate his assignments."
      },
      {
        "key": "competitorsInformation",
        "label": "Competitors Information",
        "description": "Knows full lines of competitors' products, explains features and benefits. Understands competition to address related questions."
      }
    ]
  },
  {
    "id": "organizational",
    "number": 3,
    "title": "Organizational Skills",
    "criteria": [
      {
        "key": "organizationalValueAwareness",
        "label": "Organization's Value and Policy Awareness",
        "description": "Possesses the required knowledge of all the organization's values and policies while understanding them, and the extent he follows conduct rules, regulation and adherence to company policies."
      },
      {
        "key": "properUtilizationOfResources",
        "label": "Proper Utilization of Resources",
        "description": "The ability to use the available resources effectively and in the appropriate manner (materials, devices, equipment, tools, facilities, publications, etc)."
      }
    ]
  },
  {
    "id": "interpersonal",
    "number": 4,
    "title": "Interpersonal Skills",
    "criteria": [
      {
        "key": "reliabilityAndCredibility",
        "label": "Reliability and Credibility",
        "description": "The extent to which the employee can be relied upon regarding task completion and follow up."
      },
      {
        "key": "independenceAndJudgment",
        "label": "Independence and Judgment",
        "description": "The extent to which the employee performs work with little or no supervision, with the ability to demonstrate proper judgment and decision making skills."
      },
      {
        "key": "teamSpirit",
        "label": "Team Spirit",
        "description": "The ability to facilitate inter-team collaboration through sharing of information, resources or learning. Offering help and advice when required."
      },
      {
        "key": "personalDrive",
        "label": "Personal Drive",
        "description": "The ability to recognize and act on issues that may impede opportunities that will facilitate his performance and the performance of his colleagues."
      },
      {
        "key": "creativityAndInitiative",
        "label": "Creativity and Initiative",
        "description": "The ability to propose new ideas, finding new and better ways of doing things and seeking out new assignments/additional duties."
      },
      {
        "key": "broadProspective",
        "label": "Broad Perspective",
        "description": "The ability to analyze current situations and forecast future needs to capitalize on trends and external knowledge while searching for signs of changes and opportunities early enough to inform/report to the manager."
      },
      {
        "key": "communicationSkills",
        "label": "Communication Skills",
        "description": "The ability to build good relationships internally and externally through good awareness of self and others, giving and receiving feedback, proper presentation and negotiation."
      },
      {
        "key": "planningAndOrganizing",
        "label": "Planning and Organizing",
        "description": "The ability to build a clear plan to implement the chosen strategies and activities for the Business Plan. Tracks progress on a regular basis using different internal reports and own assessment."
      }
    ]
  },
  {
    "id": "general",
    "number": 5,
    "title": "General Factors",
    "criteria": [
      {
        "key": "appearance",
        "label": "Appearance",
        "description": ""
      },
      {
        "key": "attitude",
        "label": "Attitude",
        "description": ""
      },
      {
        "key": "timing",
        "label": "Timing",
        "description": ""
      }
    ]
  }
];

export const APPRAISAL_CRITERIA: readonly (CriterionDef & {
  categoryId: string;
  categoryTitle: string;
})[] = APPRAISAL_CATEGORIES.flatMap((category) =>
  category.criteria.map((criterion) => ({
    ...criterion,
    categoryId: category.id,
    categoryTitle: category.title,
  })),
);

export const APPRAISAL_CRITERIA_KEYS = APPRAISAL_CRITERIA.map((c) => c.key);

export const CRITERION_COMMENT_MAX = 1000;
export const APPRAISAL_TEXT_MAX = 4000;
export const APPRAISAL_SHORT_TEXT_MAX = 200;
export const EMPLOYEE_COMMENT_MAX = 2000;

export const POTENTIAL_FOR_OTHER_POSITIONS = [
  { value: "HIGHER", label: "Higher" },
  { value: "LATERAL", label: "Lateral" },
  { value: "LOWER", label: "Lower" },
] as const;

export const POTENTIAL_PERIODS = [
  { value: "IMMEDIATE", label: "Immediate" },
  { value: "ONE_TO_TWO_YEARS", label: "1-2 years" },
  { value: "TWO_TO_FOUR_YEARS", label: "2-4 years" },
] as const;

export const CAREER_DEVELOPMENT_AREAS = [
  { value: "MEDICAL", label: "Medical" },
  { value: "DSM", label: "DSM" },
  { value: "MARKETING", label: "Marketing" },
  { value: "OTHERS", label: "Others" },
] as const;

// The paper form has a third, unlabeled grade option: add it here when known.
export const PROPOSED_GRADES: readonly string[] = ["A", "B"];

export function labelOf(
  options: readonly { value: string; label: string }[],
  value: string | null | undefined,
) {
  return options.find((option) => option.value === value)?.label ?? null;
}
