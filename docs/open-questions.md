# Open questions (SPEC §16)

Research on 10 December 2026. Each section gives what public sources say, the sources, what is still
undecided, and who must decide. "Unconfirmed" means no source that we opened states it. The sources list
only pages that we opened. This is not legal advice.

## 1. Hackathon rules: is code written before the day allowed?

**Known.** No public page for a "ConTech Hackathon Riyadh" on 12 December 2026 was found. Searches in
English and Arabic found other Riyadh hackathons, but none on construction technology on that date. The
only "ConTech Hackathon" pages found are from Contech Alliance and are in the United States. Those pages
have no rule on code written before the event.

**Sources.**
- Contech Alliance, "The 2026 ConTech Hackathon in partnership with Lovable" (New York, no rule on prior
  code): https://luma.com/ContechHackathon26
- Contech Alliance, "Contech Hackathon: Build Day" (Kings County, United States, no rule on prior code):
  https://luma.com/20st2roj

**Undecided (unconfirmed).** The event page, the rules, whether prior code is allowed, and who owns the IP
of submissions. The brief that the team received may contain the rules; it is not public.

**Who decides.** The organisers. Ask them in writing before the event. Have a fallback ready: show the
pre-built code as a "starting platform" and build only the demo scenario on the day, if the rules require
that.

## 2. Which IFC schema the owner requires (IFC4 Reference View or IFC 4.3)

**Known.**
- NordicBIM states that IFC 4.3 was approved as an ISO standard in January 2024,
  that "no software is currently certified" for IFC 4.3, and that the main changes concern infrastructure.
  For building projects it recommends IFC4 or IFC2x3, which have certified software.
- Saudi Arabia: no public NEOM, ROSHN, MOMAH or Balady document that names an IFC version was found.
  - A consultancy article (LRQA) states that Saudi Arabia mandated BIM for all major construction and
    engineering projects as of January 2024. It names no issuer and does not mention IFC.
  - A vendor award entry (Devoteam, Stevie Awards) states that MOMAH's Building Design Review Engine reads
    "2D CAD and 3D BIM/Revit plans", that it is integrated with Balady, with a pilot on 29 June 2024 and a
    national launch on 31 January 2025. It names no IFC version. This is a self-reported vendor claim.
  - Sports Boulevard Foundation's Arabic BIM submission guide states that all submissions must be in a BIM
    model format, "IFC or other supported BIM systems", and offers an optional Revit 2023 template. It
    names no IFC version.
  - buildingSMART Saudi Arabia (the national chapter) signed an openBIM partnership with Nemetschek in
    August 2025. The announcement does not mention an IFC version.

**Sources.**
- https://www.nordicbim.com/knowledge/en/ifc-4.3
- https://www.lrqa.com/en-ae/latest-news/new-bim-mandates-in-dubai-and-saudi-arabia/
- https://blog.stevieawards.com/hubfs/IBA25%20Gold%20Entry%20PDFs_new%20URL/351_Building%20Design%20Review%20Engine%20(BDRE).pdf
- https://sportsboulevard.sa/uploads/2024/02/submission-guidelines-BIM.pdf
- https://www.tradearabia.com/News/297795/Nemetschek-buildingSMART-to-advance-open-standards-in-Saudi-AEC_O-sector

**Undecided (unconfirmed).** The IFC version in NEOM, ROSHN, Red Sea Global or MOMAH employer's information
requirements (EIR). These documents are in tender packs, not on public sites. The two corpus files from
contractors in Saudi programmes, if any, would show what they really deliver.

**Who decides.** The owner (the programme client), in its EIR or BIM execution plan. Our default: accept
IFC2X3, IFC4 and IFC4X3 on upload, and map to IFC 4.3 concepts, because IFC 4.3 includes the IFC4 building
classes.

## 3. Who owns the mapping library built from a client's or contractor's data

**Known.** This is a contract question. No public source answers it for this product. Mapping rows hold
field names, transforms and approvals, not model geometry. They can still be confidential to the client.
If an approval row stores the approver's name, that row holds personal data under the PDPL (section 4).

**Sources.** None. We did not research contract templates.

**Undecided.** Whether the library belongs to the programme owner, to each contractor, or to us; whether
mappings learned on one programme can be reused on another.

**Who decides.** The owner and us, in the customer contract, with a lawyer.

## 4. Hosting location for Saudi government programmes (NDMO, NCA, PDPL)

**Known.**
- **Government data in the cloud.** The CST Cloud Computing Services Provisioning Regulations (version 4,
  in force since 10 October 2023) state, in Article 3-3-5 as quoted by Chambers, that a provider "must not
  transfer content comprising data of Saudi government agencies outside the Kingdom for any purpose or in
  any form", including temporary storage and backup, unless another law permits it. CMS states the same:
  "The Cloud Regulations prohibit the export of government data to cloud servers outside KSA."
- **NCA controls.** The NCA Essential Cybersecurity Controls 2024 (ECC-2:2024) removed the explicit
  in-country hosting control. Clyde & Co states that these localisation controls "have been transferred
  from the ECC-2 to the National Data Management Office", and that the ICT Regulations for government
  entities still "relate to the hosting of government data on servers located in the KSA". Chambers states
  that the NCA Cloud Cybersecurity Controls (CCC-2:2024) "no longer constitute the sole basis" for a
  residency decision.
- **CST cloud classes.** Chambers describes CST registration classes for government data: Class A (Public),
  Class B (Confidential), Class C (Secret and Top Secret).
- **Personal data (PDPL).** CMS states that the PDPL restricts the transfer of personal data outside the
  Kingdom, and that the SDAIA Data Transfer Regulation allows transfers with adequacy or safeguards such as
  standard contractual clauses. CMS also states that SDAIA "has not yet confirmed a list of territories
  deemed adequate" (as of 8 October 2025).
- **NDMO.** CMS states that the National Data Regulations require prior written consent of the regulator
  before personal data leaves the Kingdom. We did not open the NDMO standards text.

**Sources.**
- Chambers, Cloud Computing 2026, Saudi Arabia (Aldhabaan Law Firm):
  https://chambers.com/practice-guides/guides/cloud-computing-2026/saudi-arabia/trends-and-developments
- Clyde & Co, 16 January 2025:
  https://www.clydeco.com/en/insights/2025/01/saudi-arabia-essential-cybersecurity-controls
- CMS expert guide, Saudi Arabia, updated 8 October 2025:
  https://cms.law/en/int/expert-guides/cms-expert-guide-to-data-protection-and-cyber-security-laws/saudi-arabia

**Undecided (unconfirmed).** The exact NDMO localisation text after ECC-2; the classification level of IFC
models from a government programme (models of critical buildings may be Confidential or higher); whether a
model of a developer such as ROSHN counts as "data of Saudi government agencies". We did not open the
official CST, NCA or NDMO texts; the CST and Ministry of Finance copies that we tried returned errors.

**Who decides.** The owner (it classifies its data) and a Saudi lawyer. Practical default for any pilot:
host in a CST-registered cloud region in the Kingdom, keep backups in the Kingdom, and call the AI model
only through a provider or region that the owner approves, because prompts contain model data.

## 5. The product name "Naseej"

**Known.** Two companies listed on the Saudi Exchange use the name:
- **Naseej International Trading Company**, ticker 1213, Main Market (TASI), Jeddah. Carpets, rugs and
  furnishings. Founded 1953; it changed its name from Al Sorayai Trading and Industrial Group in May 2020.
- **Naseej for Technology Co.**, ticker 9538, Riyadh, founded 1989. IT services: database and information
  systems, education technology, data management, managed IT services. Its market segment (Main or Nomu)
  is unconfirmed: the page we opened does not state it.

The second company is in IT services, which is close to our class of goods and services. That raises the
conflict risk.

**Trademark search options.** The Saudi Authority for Intellectual Property (SAIP) runs the official
search. https://eservices.saip.gov.sa/ (the SAIP e-services platform) answered HTTP 200 on 10 December
2026, and https://tm.saip.gov.sa/ (the older trademark portal) redirects to a login page. A Saudi law firm
describes the steps: open the SAIP trademark search, press "Start Service", run a quick or advanced search,
then check for marks that look or sound the same in the same classes. We did not run a search.

**Sources.**
- https://stockanalysis.com/quote/tadawul/1213/company
- https://www.argaam.com/en/tadawul/tasi/naseej
- https://stockanalysis.com/quote/tadawul/9538/company/
- https://etqanlawfirm-sa.com/en/saudi-authority-for-intellectual-property/
- https://eservices.saip.gov.sa/

**Undecided.** Whether either company holds a registered "Naseej" or "نسيج" mark in the software and IT-service classes (probably Nice classes 9
and 42; a lawyer must confirm);
whether we can register the name.

**Who decides.** The owner of the product, after a search by a Saudi trademark lawyer. Use the name only
for the hackathon until then.

## 6. BCF issues back to contractors: MVP or later

**Known.**
- BCF (BIM Collaboration Format) is the buildingSMART format for issues on a model. It carries a
  description, a viewpoint (camera and screenshot) and references to model elements, not the model itself.
  It exists as a file (BCF-XML, `.bcfzip`) and as a REST API (BCF-API). Version 3.0 of both was released on
  18 June 2021; version 2.1 in January 2017.
- Tool support: Archicad imports and exports `.bcfzip` in its Markup palette. Solibri and Tekla BIMsight
  support BCF natively. Revit supports BCF through third-party add-ins (for example Kubus BCF Managers).
  FME reads and writes BCF 2.0, 2.1 and 3.0.
- BCF does not change the model. A contractor must still fix the source model in the authoring tool and
  export IFC again.

**Sources.**
- https://github.com/buildingSMART/BCF-XML (README and releases)
- https://github.com/buildingSMART/BCF-API (README and releases)
- https://help.graphisoft.com/AC/23/INT/_AC23_Help/080_Collaboration/080_Collaboration-73.htm
- https://www.bimcollab.com/en/?p=4565
- https://docs.safe.com/fme/html/FME-Form-Documentation/FME-ReadersWriters/bcf/bcf.htm

**Undecided (unconfirmed).** How many contractors in Saudi programmes use BCF today; whether the owner's
common data environment accepts BCF-API. Native BCF 3.0 support in Revit is unconfirmed.

**Who decides.** The owner, as part of its issue workflow. Recommendation: later. Naseej repairs the
data, so the contractor needs a BCF only for issues that Naseej cannot repair (missing values, wrong
geometry). A BCF 2.1 file export (the version with the widest tool support) is a small, separate feature.

## 7. Licences

### 7a. buildingSMART CC BY-ND 4.0 and derived indexes

**Known.**
- `buildingSMART/IFC4.x-development` and `IFC4.x-tooling` have a `LICENSE.md` that states CC BY-ND 4.0:
  "If you remix, transform, or build upon the material, you may not distribute the modified material."
- `buildingSMART/Certification-datasets` (source of the Infra-Rail corpus files) is CC BY 4.0, which allows
  derivatives with attribution.
- `buildingSMART/bSDD` (the GitHub repository, not the bSDD data) has an MIT licence.
- CC BY-ND 4.0 legal code: Section 2(a)(1) lets a licensee "produce and reproduce, but not Share, Adapted
  Material". Section 4 lets a licensee extract and reuse database contents, but not share Adapted Material.
  Section 2(a)(2) and Section 8 state that the licence does not restrict uses that need no permission
  (exceptions and limitations).

**Reading (not legal advice).** Building an index locally at setup is producing Adapted Material for own
use, which the licence allows. Committing, publishing or shipping the index to customers is sharing
Adapted Material, which the licence does not allow without permission. Facts such as property names and
data types may not be protected by copyright at all, but that depends on the jurisdiction. SPEC §7d
already follows the safe reading.

**Sources.**
- https://github.com/buildingSMART/IFC4.x-development (LICENSE.md)
- https://github.com/buildingSMART/IFC4.x-tooling (LICENSE.md)
- https://github.com/buildingSMART/Certification-datasets (LICENSE)
- https://creativecommons.org/licenses/by-nd/4.0/legalcode.en

**Undecided (unconfirmed).** Whether buildingSMART treats a (pset, property, definition) index as Adapted
Material; whether it grants permission for a commercial hosted service; the licence of bSDD API data (we
did not open the bSDD terms). The IFC 4.3 documentation site refused our fetch, so we did not read its
notice on prior written consent.

**Who decides.** buildingSMART International (ask for written permission before a commercial launch) and a
lawyer.

### 7b. KIT files (AC20-FZK-Haus.ifc, AC20-Institute-Var-2.ifc)

**Known.** The KIT IFC Examples page on ifcwiki.org states: "These examples are made by the Institute for
Applied Computer Science (IAI) at the Karlsruhe Institute of Technology (KIT), and are for unrestricted
use. If you use these examples for publications, please provide the following source: Institute for
Automation and Applied Informatics (IAI) / Karlsruhe Institute of Technology (KIT)". The files download
with no login or form. Both are in `data/corpus/manual/` with size and sha256 in `data/corpus/corpus.yml`.

**Sources.**
- https://www.ifcwiki.org/index.php?title=KIT_IFC_Examples
- https://www.iai.kit.edu/ifc (links to the ifcwiki page)

**Undecided.** Nothing blocks demo use. Cite KIT IAI on any slide or page that shows them.

**Who decides.** No decision needed.

### 7c. Molio House (buildingSMART Denmark)

**Known.** The download page is
https://molio.dk/om-molio/en-del-af-molio/buildingsmart-danmark/publikationer/hent-molio-huset-engelsk/.
It states: "To download the example project, you must fill in the fields below." The form asks for name,
company and e-mail. The text under the "Send" button states that by pressing it, the user gives
buildingSMART Danmark permission to send professionally relevant e-mails including marketing, to use
traffic data and customer information to personalise the newsletter, and to use the information for
targeted advertising on social media. Consent can be withdrawn later. The model was updated in November
2022 to test IDS. The page has no licence or terms-of-use text for the model files.

**Manual steps for the user.** Open the page above, fill in name, company and e-mail, press "Send" (this
accepts the marketing consent), download the files, and put them in `data/corpus/manual/molio/`. Read any
licence file inside the download before showing it publicly.

**Sources.** The download page above.

**Undecided (unconfirmed).** The licence of the files; whether a public demo or a derived (repaired) copy
is allowed.

**Who decides.** buildingSMART Denmark (Molio). Ask them by e-mail before showing it in public.

### 7d. viktor-platform/ifc-sample-models

**Known.** The repository has no licence file (GitHub reports no licence). The README states: "These
sample IFC models are provided for demonstration purposes." With no licence, copyright law gives no right
to redistribute; demonstration use is the only stated purpose.

**Sources.** https://github.com/viktor-platform/ifc-sample-models (README)

**Undecided.** Whether showing the file in a public pitch and publishing screenshots is allowed.

**Who decides.** VIKTOR. Ask them, or use KIT files for anything public.

### 7e. buildingsmart-community/Community-Sample-Test-Files

**Known.** The repository uses Git LFS: its `.gitattributes` routes `*.ifc`, `*.ifcxml`, `*.zip` and other
types through LFS, and the 172 `.ifc` entries in the Git tree are LFS pointer files. The repository has no
licence file, but the README states that contributors publish "under the Creative Commons Attribution 4.0
International License" and that the files are "NOT official buildingSMART examples". GitHub reports a
repository size of about 209 MB without the LFS objects.

**Sources.** https://github.com/buildingsmart-community/Community-Sample-Test-Files (README,
`.gitattributes`, tree)

**Manual steps for the user.**

```sh
git lfs install
git clone https://github.com/buildingsmart-community/Community-Sample-Test-Files.git data/corpus/manual/community
```

To fetch only one schema folder:

```sh
GIT_LFS_SKIP_SMUDGE=1 git clone --filter=blob:none --sparse \
  https://github.com/buildingsmart-community/Community-Sample-Test-Files.git data/corpus/manual/community
cd data/corpus/manual/community
git sparse-checkout set "IFC 4.0.2.1 (IFC 4)"
git lfs pull --include="IFC 4.0.2.1 (IFC 4)/**"
```

**Who decides.** No decision needed for local tests (CC BY 4.0 per the README). Check each folder's README
for the original author before showing a file in public.
