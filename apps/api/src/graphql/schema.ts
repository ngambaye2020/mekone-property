export const typeDefs = /* GraphQL */ `
  "Money is always a whole number of US cents. Dates are YYYY-MM-DD, and timestamps are ISO 8601 in UTC."
  type Query {
    config: Config!
    me: Me
    availableUnits: [Unit!]!
    unit(id: ID!): Unit!
    properties: [Property!]!
    units: [Unit!]!
    myApplications: [Application!]!
    application(id: ID!): Application!
    applications(status: ApplicationStatus!): [Application!]!
    myLeases: [Lease!]!
    lease(id: ID!): Lease!
    leases(statuses: [LeaseStatus!]!): [Lease!]!
    notifications: [Notification!]!
  }

  type Mutation {
    createProperty(input: PropertyInput!): Property!
    createUnit(input: UnitInput!): Unit!
    listUnitAgain(unitId: ID!): Unit!

    submitApplication(input: ApplicationInput!): Application!
    payApplicationFee(applicationId: ID!): Payment!
    decideApplication(id: ID!, approve: Boolean!, reason: String! = ""): Application!
    withdrawApplication(id: ID!): Application!

    createLease(applicationId: ID!, startDate: String!): Lease!
    signLease(input: SignInput!): Lease!
    payMoveInCosts(leaseId: ID!): Payment!
    payBalance(leaseId: ID!): Payment!

    issueInspectionPin(leaseId: ID!): DoorPin!
    newDoorPin(leaseId: ID!): DoorPin!
    requestPhotoUpload(input: PhotoInput!): PhotoUpload!
    confirmPhotoUpload(leaseId: ID!, photoId: ID!): Photo!
    submitMoveInInspection(leaseId: ID!, items: [InspectionItemInput!]!): MoveInResult!

    giveNotice(leaseId: ID!, moveOutDate: String!): Lease!
    submitMoveOutInspection(leaseId: ID!, vacatedOn: String!, items: [InspectionItemInput!]!): Lease!
    finalizeDeposit(leaseId: ID!, deductions: [DeductionInput!]!): Lease!
    recordRefund(leaseId: ID!, reference: String!): Lease!

    "Stands in for the bank while payments are mocked."
    simulateBank(paymentId: ID!, outcome: BankOutcome!): Payment!

    "Counts this browser once and returns the number of unique visitors. Open to everyone."
    countVisit(visitorId: ID): Int!
  }

  type Config {
    demoPayments: Boolean!
  }

  type Me {
    email: String!
    name: String!
    isManager: Boolean!
  }

  type Property {
    id: ID!
    name: String!
    address: String!
    state: String!
    timeZone: String!
    applicationFee: Int!
    minCreditScore: Int!
    minIncomeMultiple: Float!
    depositReturnDays: Int!
    noticeDays: Int!
  }

  enum UnitStatus {
    AVAILABLE
    HELD
    OCCUPIED
    TURNOVER
  }

  type Unit {
    id: ID!
    label: String!
    propertyName: String!
    address: String!
    bedrooms: Int!
    bathrooms: Float!
    rent: Int!
    deposit: Int!
    status: UnitStatus!
    property: Property!
  }

  enum ApplicationStatus {
    AWAITING_FEE
    SCREENING
    NEEDS_REVIEW
    APPROVED
    DENIED
    WITHDRAWN
    LEASED
  }

  type Person {
    name: String!
    email: String!
  }

  type Application {
    id: ID!
    unitId: ID!
    unitLabel: String!
    applicant: Person!
    roommates: [Person!]!
    phone: String!
    employer: String!
    statedMonthlyIncome: Int!
    desiredMoveIn: String!
    createdAt: String!
    status: ApplicationStatus!
    notice: String
    leaseId: ID
    payments: [Payment!]!
    "Only managers see this."
    review: ApplicationReview
  }

  type ApplicationReview {
    creditScore: Int
    evictionsLast7Years: Int
    verifiedMonthlyIncome: Int
    reasons: [String!]!
    decidedBy: String
  }

  enum PaymentStatus {
    CREATED
    PROCESSING
    SETTLED
    FAILED
    RETURNED
  }

  type Payment {
    id: ID!
    purpose: String!
    total: Int!
    lines: [PaymentLine!]!
    status: PaymentStatus!
    checkoutUrl: String
    createdAt: String!
    note: String
  }

  type PaymentLine {
    label: String!
    amount: Int!
  }

  enum LeaseStatus {
    PENDING_SIGNATURE
    PENDING_PAYMENT
    PAYMENT_PROCESSING
    READY_FOR_MOVE_IN
    ACTIVE
    NOTICE_GIVEN
    DEPOSIT_REVIEW
    REFUND_PENDING
    CLOSED
    EXPIRED
  }

  type Signer {
    name: String!
    email: String!
    signedAt: String
  }

  type Lease {
    id: ID!
    unitId: ID!
    unitLabel: String!
    status: LeaseStatus!
    rent: Int!
    deposit: Int!
    firstRent: Int!
    startDate: String!
    endDate: String!
    holdExpiresAt: String!
    signers: [Signer!]!
    documentUrl: String!
    documentHash: String!
    signedDocumentUrl: String
    nextRentDate: String!
    hasInspectionPin: Boolean!
    moveOutDate: String
    vacatedOn: String
    refundDeadline: String
    settlement: Settlement
    deductions: [Deduction!]!
    refundRef: String
    receiptUrl: String
    "Only managers see this."
    alert: String
    rentDue: Int!
    depositDue: Int!
    checklist: [ChecklistRoom!]!
    comparison: [ComparisonRow!]!
    photos: [Photo!]!
    payments: [Payment!]!
    ledger: [LedgerEntry!]!
    balances: [AccountBalance!]!
  }

  type Settlement {
    deposit: Int!
    totalDeductions: Int!
    withheld: Int!
    refund: Int!
    excess: Int!
  }

  type Deduction {
    room: String!
    item: String!
    description: String!
    amount: Int!
  }

  type ChecklistRoom {
    room: String!
    items: [String!]!
  }

  enum Condition {
    GOOD
    WORN
    DAMAGED
    MISSING
  }

  type ComparisonRow {
    room: String!
    item: String!
    before: Condition
    after: Condition
    worsened: Boolean!
  }

  enum InspectionPhase {
    MOVE_IN
    MOVE_OUT
  }

  type Photo {
    id: ID!
    phase: InspectionPhase!
    room: String!
    item: String!
    url: String!
    createdAt: String!
  }

  type LedgerEntry {
    id: ID!
    date: String!
    memo: String!
    lines: [LedgerLine!]!
  }

  type LedgerLine {
    account: String!
    amount: Int!
  }

  type AccountBalance {
    account: String!
    amount: Int!
  }

  type Notification {
    id: ID!
    title: String!
    body: String!
    link: String!
    createdAt: String!
  }

  "The PIN is shown once and never stored."
  type DoorPin {
    pin: String!
    expiresAt: String
  }

  type MoveInResult {
    lease: Lease!
    pin: String!
  }

  type PhotoUpload {
    photoId: ID!
    uploadUrl: String!
  }

  enum BankOutcome {
    SETTLED
    FAILED
    RETURNED
  }

  input PropertyInput {
    name: String!
    address: String!
    state: String!
    timeZone: String!
    applicationFeeCents: Int!
    minCreditScore: Int!
    minIncomeMultiple: Float!
    depositReturnDays: Int!
    noticeDays: Int!
  }

  input UnitInput {
    propertyId: ID!
    label: String!
    bedrooms: Int!
    bathrooms: Float!
    rentCents: Int!
    depositCents: Int!
  }

  input PersonInput {
    name: String!
    email: String!
  }

  input ApplicationInput {
    unitId: ID!
    fullName: String!
    phone: String!
    employer: String!
    statedMonthlyIncomeCents: Int!
    desiredMoveIn: String!
    roommates: [PersonInput!]!
    consentToScreening: Boolean!
  }

  input SignInput {
    leaseId: ID!
    typedName: String!
    documentHash: String!
    agree: Boolean!
  }

  input PhotoInput {
    leaseId: ID!
    room: String!
    item: String!
    contentType: String!
    sizeBytes: Int!
  }

  input InspectionItemInput {
    room: String!
    item: String!
    condition: Condition!
    notes: String! = ""
  }

  input DeductionInput {
    room: String!
    item: String!
    description: String!
    amount: Int!
  }
`;
