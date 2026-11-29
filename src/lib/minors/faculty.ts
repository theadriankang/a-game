// Which faculty (or school) a programme's department belongs to, for the Pathways page's faculty filter.
//
// A programme record only carries the department that runs it ("Physics", "Centre for Language Studies",
// "NUS Cities"), and a few say two ("Biological Sciences & Geography"), so the grouping lives here rather than in the
// data. Two-department names go with the first one named, except where the programmes docs
// (docs/programmes-pipeline.md) already place the programme: Geosciences (Geography & Science) counts as Science, and
// so does Aquatic Ecology, even though their pages sit on the Geography site. The FASS Office of Programmes is part of FASS.
//
// A department missing from this list still works: it is shown under OTHER_FACULTY. `npm run programmes:selftest`
// fails when a published programme's department isn't listed, so a new one gets put in the right place here.

export const OTHER_FACULTY = "Other centres";

// In the order the filter lists them.
export const FACULTY_DEPARTMENTS: Record<string, string[]> = {
  "School of Computing": ["NUS Computing"],
  "Faculty of Science": [
    "Biological Sciences",
    "Biological Sciences & Chemistry",
    "Biological Sciences & Geography",
    "Chemistry",
    "Data Science & Statistics",
    "Food Science & Technology",
    "Geography & Science",
    "Mathematics",
    "Pharmacy & Pharmaceutical Sciences",
    "Physics",
    "Physics & Chemistry",
  ],
  "College of Design and Engineering": [
    "Architecture",
    "Biomedical Engineering",
    "Built Environment",
    "Chemical & Biomolecular Engineering",
    "Civil & Environmental Engineering",
    "Electrical & Computer Engineering",
    "Engineering Design & Innovation Centre",
    "Engineering Science Programme",
    "Industrial Design",
    "Industrial Systems Engineering & Management",
    "Materials Science & Engineering",
    "Mechanical Engineering",
    "NUS Cities",
  ],
  "Faculty of Arts and Social Sciences": [
    "Centre for Language Studies",
    "Chinese Studies",
    "Communications & New Media",
    "Economics",
    "English Language & Translation Studies",
    "English, Linguistics & Theatre Studies",
    "Geography",
    "Geography & Real Estate",
    "History",
    "Japanese Studies",
    "Malay Studies",
    "Office of Programmes",
    "Philosophy",
    "Political Science",
    "Psychology",
    "Social Work",
    "Sociology & Anthropology",
    "South Asian Studies",
    "Southeast Asian Studies",
  ],
  "NUS Business School": ["NUS Business School"],
  "Yong Loo Lin School of Medicine": ["Biomedical Informatics", "Yong Loo Lin School of Medicine"],
  "Saw Swee Hock School of Public Health": ["Saw Swee Hock School of Public Health"],
  "Yong Siew Toh Conservatory of Music": ["Yong Siew Toh Conservatory of Music"],
  // University-level centres that sit in no faculty. Keep this last: it is also where an unlisted department goes.
  [OTHER_FACULTY]: ["Chua Thian Poh Community Leadership Centre"],
};

const FACULTY_BY_DEPARTMENT = new Map<string, string>();
for (const [faculty, departments] of Object.entries(FACULTY_DEPARTMENTS)) {
  for (const department of departments) FACULTY_BY_DEPARTMENT.set(department, faculty);
}

/** Every faculty the filter can show, in order (the catch-all is last). */
export const FACULTIES = Object.keys(FACULTY_DEPARTMENTS);

export const isKnownDepartment = (department: string) => FACULTY_BY_DEPARTMENT.has(department);

export const facultyOf = (department: string) => FACULTY_BY_DEPARTMENT.get(department) ?? OTHER_FACULTY;
