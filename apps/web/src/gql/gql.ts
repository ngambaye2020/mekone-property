/* eslint-disable */
import * as types from './graphql.ts';
import type { TypedDocumentNode as DocumentNode } from '@graphql-typed-document-node/core';

/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n  mutation Finalize($leaseId: ID!, $deductions: [DeductionInput!]!) {\n    finalizeDeposit(leaseId: $leaseId, deductions: $deductions) {\n      id\n      status\n    }\n  }\n": typeof types.FinalizeDocument,
    "\n  mutation RequestUpload($input: PhotoInput!) {\n    requestPhotoUpload(input: $input) {\n      photoId\n      uploadUrl\n    }\n  }\n": typeof types.RequestUploadDocument,
    "\n  mutation ConfirmUpload($leaseId: ID!, $photoId: ID!) {\n    confirmPhotoUpload(leaseId: $leaseId, photoId: $photoId) {\n      id\n    }\n  }\n": typeof types.ConfirmUploadDocument,
    "\n  query Config {\n    config {\n      demoPayments\n    }\n  }\n": typeof types.ConfigDocument,
    "\n  mutation Simulate($paymentId: ID!, $outcome: BankOutcome!) {\n    simulateBank(paymentId: $paymentId, outcome: $outcome) {\n      id\n      status\n    }\n  }\n": typeof types.SimulateDocument,
    "\n  mutation CountVisit($visitorId: ID) {\n    countVisit(visitorId: $visitorId)\n  }\n": typeof types.CountVisitDocument,
    "\n  query Account {\n    myApplications {\n      id\n      unitLabel\n      status\n    }\n    myLeases {\n      id\n      unitLabel\n      status\n    }\n    notifications {\n      id\n      title\n      body\n      link\n      createdAt\n    }\n  }\n": typeof types.AccountDocument,
    "\n  query Application($id: ID!) {\n    application(id: $id) {\n      id\n      unitLabel\n      status\n      phone\n      employer\n      statedMonthlyIncome\n      desiredMoveIn\n      notice\n      leaseId\n      applicant {\n        name\n        email\n      }\n      roommates {\n        name\n        email\n      }\n      payments {\n        id\n        purpose\n        total\n        status\n        createdAt\n        note\n      }\n      review {\n        creditScore\n        evictionsLast7Years\n        verifiedMonthlyIncome\n        reasons\n        decidedBy\n      }\n    }\n  }\n": typeof types.ApplicationDocument,
    "\n  mutation Decide($id: ID!, $approve: Boolean!, $reason: String!) {\n    decideApplication(id: $id, approve: $approve, reason: $reason) {\n      id\n      status\n    }\n  }\n": typeof types.DecideDocument,
    "\n  mutation Withdraw($id: ID!) {\n    withdrawApplication(id: $id) {\n      id\n      status\n    }\n  }\n": typeof types.WithdrawDocument,
    "\n  mutation CreateLease($applicationId: ID!, $startDate: String!) {\n    createLease(applicationId: $applicationId, startDate: $startDate) {\n      id\n    }\n  }\n": typeof types.CreateLeaseDocument,
    "\n  query UnitToApply($id: ID!) {\n    unit(id: $id) {\n      id\n      label\n      propertyName\n      rent\n      status\n      property {\n        id\n        applicationFee\n        minCreditScore\n        minIncomeMultiple\n      }\n    }\n  }\n": typeof types.UnitToApplyDocument,
    "\n  mutation SubmitApplication($input: ApplicationInput!) {\n    submitApplication(input: $input) {\n      id\n      status\n    }\n  }\n": typeof types.SubmitApplicationDocument,
    "\n  mutation PayFee($applicationId: ID!) {\n    payApplicationFee(applicationId: $applicationId) {\n      id\n      status\n      checkoutUrl\n    }\n  }\n": typeof types.PayFeeDocument,
    "\n  query AvailableUnits {\n    availableUnits {\n      id\n      label\n      propertyName\n      address\n      bedrooms\n      bathrooms\n      rent\n      deposit\n      property {\n        id\n        applicationFee\n      }\n    }\n  }\n": typeof types.AvailableUnitsDocument,
    "\n  query Lease($id: ID!) {\n    lease(id: $id) {\n      id\n      unitLabel\n      status\n      rent\n      deposit\n      firstRent\n      startDate\n      endDate\n      holdExpiresAt\n      documentUrl\n      documentHash\n      signedDocumentUrl\n      nextRentDate\n      hasInspectionPin\n      moveOutDate\n      vacatedOn\n      refundDeadline\n      refundRef\n      receiptUrl\n      alert\n      rentDue\n      depositDue\n      signers {\n        name\n        email\n        signedAt\n      }\n      settlement {\n        deposit\n        totalDeductions\n        withheld\n        refund\n        excess\n      }\n      deductions {\n        room\n        item\n        description\n        amount\n      }\n      checklist {\n        room\n        items\n      }\n      comparison {\n        room\n        item\n        before\n        after\n        worsened\n      }\n      photos {\n        id\n        phase\n        room\n        item\n        url\n      }\n      payments {\n        id\n        purpose\n        total\n        status\n        createdAt\n        note\n      }\n      ledger {\n        id\n        date\n        memo\n        lines {\n          account\n          amount\n        }\n      }\n      balances {\n        account\n        amount\n      }\n    }\n  }\n": typeof types.LeaseDocument,
    "\n  mutation Sign($input: SignInput!) {\n    signLease(input: $input) {\n      id\n      status\n    }\n  }\n": typeof types.SignDocument,
    "\n  mutation PayMoveIn($leaseId: ID!) {\n    payMoveInCosts(leaseId: $leaseId) {\n      id\n      checkoutUrl\n    }\n  }\n": typeof types.PayMoveInDocument,
    "\n  mutation PayBalance($leaseId: ID!) {\n    payBalance(leaseId: $leaseId) {\n      id\n      checkoutUrl\n    }\n  }\n": typeof types.PayBalanceDocument,
    "\n  mutation InspectionPin($leaseId: ID!) {\n    issueInspectionPin(leaseId: $leaseId) {\n      pin\n      expiresAt\n    }\n  }\n": typeof types.InspectionPinDocument,
    "\n  mutation NewPin($leaseId: ID!) {\n    newDoorPin(leaseId: $leaseId) {\n      pin\n    }\n  }\n": typeof types.NewPinDocument,
    "\n  mutation MoveIn($leaseId: ID!, $items: [InspectionItemInput!]!) {\n    submitMoveInInspection(leaseId: $leaseId, items: $items) {\n      pin\n      lease {\n        id\n        status\n      }\n    }\n  }\n": typeof types.MoveInDocument,
    "\n  mutation Notice($leaseId: ID!, $moveOutDate: String!) {\n    giveNotice(leaseId: $leaseId, moveOutDate: $moveOutDate) {\n      id\n      status\n    }\n  }\n": typeof types.NoticeDocument,
    "\n  mutation MoveOut($leaseId: ID!, $vacatedOn: String!, $items: [InspectionItemInput!]!) {\n    submitMoveOutInspection(leaseId: $leaseId, vacatedOn: $vacatedOn, items: $items) {\n      id\n      status\n    }\n  }\n": typeof types.MoveOutDocument,
    "\n  mutation RecordRefund($leaseId: ID!, $reference: String!) {\n    recordRefund(leaseId: $leaseId, reference: $reference) {\n      id\n      status\n    }\n  }\n": typeof types.RecordRefundDocument,
    "\n  query Manage {\n    applications(status: NEEDS_REVIEW) {\n      id\n      unitLabel\n      status\n      applicant {\n        name\n      }\n    }\n    deposits: leases(statuses: [DEPOSIT_REVIEW, REFUND_PENDING]) {\n      id\n      unitLabel\n      status\n      refundDeadline\n    }\n    current: leases(\n      statuses: [PENDING_SIGNATURE, PENDING_PAYMENT, PAYMENT_PROCESSING, READY_FOR_MOVE_IN, ACTIVE, NOTICE_GIVEN]\n    ) {\n      id\n      unitLabel\n      status\n      alert\n      signers {\n        name\n      }\n    }\n    units {\n      id\n      label\n      propertyName\n      rent\n      deposit\n      status\n    }\n    properties {\n      id\n      name\n      state\n      depositReturnDays\n    }\n  }\n": typeof types.ManageDocument,
    "\n  mutation AddProperty($input: PropertyInput!) {\n    createProperty(input: $input) {\n      id\n    }\n  }\n": typeof types.AddPropertyDocument,
    "\n  mutation AddUnit($input: UnitInput!) {\n    createUnit(input: $input) {\n      id\n    }\n  }\n": typeof types.AddUnitDocument,
    "\n  mutation ListAgain($unitId: ID!) {\n    listUnitAgain(unitId: $unitId) {\n      id\n      status\n    }\n  }\n": typeof types.ListAgainDocument,
};
const documents: Documents = {
    "\n  mutation Finalize($leaseId: ID!, $deductions: [DeductionInput!]!) {\n    finalizeDeposit(leaseId: $leaseId, deductions: $deductions) {\n      id\n      status\n    }\n  }\n": types.FinalizeDocument,
    "\n  mutation RequestUpload($input: PhotoInput!) {\n    requestPhotoUpload(input: $input) {\n      photoId\n      uploadUrl\n    }\n  }\n": types.RequestUploadDocument,
    "\n  mutation ConfirmUpload($leaseId: ID!, $photoId: ID!) {\n    confirmPhotoUpload(leaseId: $leaseId, photoId: $photoId) {\n      id\n    }\n  }\n": types.ConfirmUploadDocument,
    "\n  query Config {\n    config {\n      demoPayments\n    }\n  }\n": types.ConfigDocument,
    "\n  mutation Simulate($paymentId: ID!, $outcome: BankOutcome!) {\n    simulateBank(paymentId: $paymentId, outcome: $outcome) {\n      id\n      status\n    }\n  }\n": types.SimulateDocument,
    "\n  mutation CountVisit($visitorId: ID) {\n    countVisit(visitorId: $visitorId)\n  }\n": types.CountVisitDocument,
    "\n  query Account {\n    myApplications {\n      id\n      unitLabel\n      status\n    }\n    myLeases {\n      id\n      unitLabel\n      status\n    }\n    notifications {\n      id\n      title\n      body\n      link\n      createdAt\n    }\n  }\n": types.AccountDocument,
    "\n  query Application($id: ID!) {\n    application(id: $id) {\n      id\n      unitLabel\n      status\n      phone\n      employer\n      statedMonthlyIncome\n      desiredMoveIn\n      notice\n      leaseId\n      applicant {\n        name\n        email\n      }\n      roommates {\n        name\n        email\n      }\n      payments {\n        id\n        purpose\n        total\n        status\n        createdAt\n        note\n      }\n      review {\n        creditScore\n        evictionsLast7Years\n        verifiedMonthlyIncome\n        reasons\n        decidedBy\n      }\n    }\n  }\n": types.ApplicationDocument,
    "\n  mutation Decide($id: ID!, $approve: Boolean!, $reason: String!) {\n    decideApplication(id: $id, approve: $approve, reason: $reason) {\n      id\n      status\n    }\n  }\n": types.DecideDocument,
    "\n  mutation Withdraw($id: ID!) {\n    withdrawApplication(id: $id) {\n      id\n      status\n    }\n  }\n": types.WithdrawDocument,
    "\n  mutation CreateLease($applicationId: ID!, $startDate: String!) {\n    createLease(applicationId: $applicationId, startDate: $startDate) {\n      id\n    }\n  }\n": types.CreateLeaseDocument,
    "\n  query UnitToApply($id: ID!) {\n    unit(id: $id) {\n      id\n      label\n      propertyName\n      rent\n      status\n      property {\n        id\n        applicationFee\n        minCreditScore\n        minIncomeMultiple\n      }\n    }\n  }\n": types.UnitToApplyDocument,
    "\n  mutation SubmitApplication($input: ApplicationInput!) {\n    submitApplication(input: $input) {\n      id\n      status\n    }\n  }\n": types.SubmitApplicationDocument,
    "\n  mutation PayFee($applicationId: ID!) {\n    payApplicationFee(applicationId: $applicationId) {\n      id\n      status\n      checkoutUrl\n    }\n  }\n": types.PayFeeDocument,
    "\n  query AvailableUnits {\n    availableUnits {\n      id\n      label\n      propertyName\n      address\n      bedrooms\n      bathrooms\n      rent\n      deposit\n      property {\n        id\n        applicationFee\n      }\n    }\n  }\n": types.AvailableUnitsDocument,
    "\n  query Lease($id: ID!) {\n    lease(id: $id) {\n      id\n      unitLabel\n      status\n      rent\n      deposit\n      firstRent\n      startDate\n      endDate\n      holdExpiresAt\n      documentUrl\n      documentHash\n      signedDocumentUrl\n      nextRentDate\n      hasInspectionPin\n      moveOutDate\n      vacatedOn\n      refundDeadline\n      refundRef\n      receiptUrl\n      alert\n      rentDue\n      depositDue\n      signers {\n        name\n        email\n        signedAt\n      }\n      settlement {\n        deposit\n        totalDeductions\n        withheld\n        refund\n        excess\n      }\n      deductions {\n        room\n        item\n        description\n        amount\n      }\n      checklist {\n        room\n        items\n      }\n      comparison {\n        room\n        item\n        before\n        after\n        worsened\n      }\n      photos {\n        id\n        phase\n        room\n        item\n        url\n      }\n      payments {\n        id\n        purpose\n        total\n        status\n        createdAt\n        note\n      }\n      ledger {\n        id\n        date\n        memo\n        lines {\n          account\n          amount\n        }\n      }\n      balances {\n        account\n        amount\n      }\n    }\n  }\n": types.LeaseDocument,
    "\n  mutation Sign($input: SignInput!) {\n    signLease(input: $input) {\n      id\n      status\n    }\n  }\n": types.SignDocument,
    "\n  mutation PayMoveIn($leaseId: ID!) {\n    payMoveInCosts(leaseId: $leaseId) {\n      id\n      checkoutUrl\n    }\n  }\n": types.PayMoveInDocument,
    "\n  mutation PayBalance($leaseId: ID!) {\n    payBalance(leaseId: $leaseId) {\n      id\n      checkoutUrl\n    }\n  }\n": types.PayBalanceDocument,
    "\n  mutation InspectionPin($leaseId: ID!) {\n    issueInspectionPin(leaseId: $leaseId) {\n      pin\n      expiresAt\n    }\n  }\n": types.InspectionPinDocument,
    "\n  mutation NewPin($leaseId: ID!) {\n    newDoorPin(leaseId: $leaseId) {\n      pin\n    }\n  }\n": types.NewPinDocument,
    "\n  mutation MoveIn($leaseId: ID!, $items: [InspectionItemInput!]!) {\n    submitMoveInInspection(leaseId: $leaseId, items: $items) {\n      pin\n      lease {\n        id\n        status\n      }\n    }\n  }\n": types.MoveInDocument,
    "\n  mutation Notice($leaseId: ID!, $moveOutDate: String!) {\n    giveNotice(leaseId: $leaseId, moveOutDate: $moveOutDate) {\n      id\n      status\n    }\n  }\n": types.NoticeDocument,
    "\n  mutation MoveOut($leaseId: ID!, $vacatedOn: String!, $items: [InspectionItemInput!]!) {\n    submitMoveOutInspection(leaseId: $leaseId, vacatedOn: $vacatedOn, items: $items) {\n      id\n      status\n    }\n  }\n": types.MoveOutDocument,
    "\n  mutation RecordRefund($leaseId: ID!, $reference: String!) {\n    recordRefund(leaseId: $leaseId, reference: $reference) {\n      id\n      status\n    }\n  }\n": types.RecordRefundDocument,
    "\n  query Manage {\n    applications(status: NEEDS_REVIEW) {\n      id\n      unitLabel\n      status\n      applicant {\n        name\n      }\n    }\n    deposits: leases(statuses: [DEPOSIT_REVIEW, REFUND_PENDING]) {\n      id\n      unitLabel\n      status\n      refundDeadline\n    }\n    current: leases(\n      statuses: [PENDING_SIGNATURE, PENDING_PAYMENT, PAYMENT_PROCESSING, READY_FOR_MOVE_IN, ACTIVE, NOTICE_GIVEN]\n    ) {\n      id\n      unitLabel\n      status\n      alert\n      signers {\n        name\n      }\n    }\n    units {\n      id\n      label\n      propertyName\n      rent\n      deposit\n      status\n    }\n    properties {\n      id\n      name\n      state\n      depositReturnDays\n    }\n  }\n": types.ManageDocument,
    "\n  mutation AddProperty($input: PropertyInput!) {\n    createProperty(input: $input) {\n      id\n    }\n  }\n": types.AddPropertyDocument,
    "\n  mutation AddUnit($input: UnitInput!) {\n    createUnit(input: $input) {\n      id\n    }\n  }\n": types.AddUnitDocument,
    "\n  mutation ListAgain($unitId: ID!) {\n    listUnitAgain(unitId: $unitId) {\n      id\n      status\n    }\n  }\n": types.ListAgainDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 *
 *
 * @example
 * ```ts
 * const query = graphql(`query GetUser($id: ID!) { user(id: $id) { name } }`);
 * ```
 *
 * The query argument is unknown!
 * Please regenerate the types.
 */
export function graphql(source: string): unknown;

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Finalize($leaseId: ID!, $deductions: [DeductionInput!]!) {\n    finalizeDeposit(leaseId: $leaseId, deductions: $deductions) {\n      id\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation Finalize($leaseId: ID!, $deductions: [DeductionInput!]!) {\n    finalizeDeposit(leaseId: $leaseId, deductions: $deductions) {\n      id\n      status\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RequestUpload($input: PhotoInput!) {\n    requestPhotoUpload(input: $input) {\n      photoId\n      uploadUrl\n    }\n  }\n"): (typeof documents)["\n  mutation RequestUpload($input: PhotoInput!) {\n    requestPhotoUpload(input: $input) {\n      photoId\n      uploadUrl\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ConfirmUpload($leaseId: ID!, $photoId: ID!) {\n    confirmPhotoUpload(leaseId: $leaseId, photoId: $photoId) {\n      id\n    }\n  }\n"): (typeof documents)["\n  mutation ConfirmUpload($leaseId: ID!, $photoId: ID!) {\n    confirmPhotoUpload(leaseId: $leaseId, photoId: $photoId) {\n      id\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Config {\n    config {\n      demoPayments\n    }\n  }\n"): (typeof documents)["\n  query Config {\n    config {\n      demoPayments\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Simulate($paymentId: ID!, $outcome: BankOutcome!) {\n    simulateBank(paymentId: $paymentId, outcome: $outcome) {\n      id\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation Simulate($paymentId: ID!, $outcome: BankOutcome!) {\n    simulateBank(paymentId: $paymentId, outcome: $outcome) {\n      id\n      status\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CountVisit($visitorId: ID) {\n    countVisit(visitorId: $visitorId)\n  }\n"): (typeof documents)["\n  mutation CountVisit($visitorId: ID) {\n    countVisit(visitorId: $visitorId)\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Account {\n    myApplications {\n      id\n      unitLabel\n      status\n    }\n    myLeases {\n      id\n      unitLabel\n      status\n    }\n    notifications {\n      id\n      title\n      body\n      link\n      createdAt\n    }\n  }\n"): (typeof documents)["\n  query Account {\n    myApplications {\n      id\n      unitLabel\n      status\n    }\n    myLeases {\n      id\n      unitLabel\n      status\n    }\n    notifications {\n      id\n      title\n      body\n      link\n      createdAt\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Application($id: ID!) {\n    application(id: $id) {\n      id\n      unitLabel\n      status\n      phone\n      employer\n      statedMonthlyIncome\n      desiredMoveIn\n      notice\n      leaseId\n      applicant {\n        name\n        email\n      }\n      roommates {\n        name\n        email\n      }\n      payments {\n        id\n        purpose\n        total\n        status\n        createdAt\n        note\n      }\n      review {\n        creditScore\n        evictionsLast7Years\n        verifiedMonthlyIncome\n        reasons\n        decidedBy\n      }\n    }\n  }\n"): (typeof documents)["\n  query Application($id: ID!) {\n    application(id: $id) {\n      id\n      unitLabel\n      status\n      phone\n      employer\n      statedMonthlyIncome\n      desiredMoveIn\n      notice\n      leaseId\n      applicant {\n        name\n        email\n      }\n      roommates {\n        name\n        email\n      }\n      payments {\n        id\n        purpose\n        total\n        status\n        createdAt\n        note\n      }\n      review {\n        creditScore\n        evictionsLast7Years\n        verifiedMonthlyIncome\n        reasons\n        decidedBy\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Decide($id: ID!, $approve: Boolean!, $reason: String!) {\n    decideApplication(id: $id, approve: $approve, reason: $reason) {\n      id\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation Decide($id: ID!, $approve: Boolean!, $reason: String!) {\n    decideApplication(id: $id, approve: $approve, reason: $reason) {\n      id\n      status\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Withdraw($id: ID!) {\n    withdrawApplication(id: $id) {\n      id\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation Withdraw($id: ID!) {\n    withdrawApplication(id: $id) {\n      id\n      status\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation CreateLease($applicationId: ID!, $startDate: String!) {\n    createLease(applicationId: $applicationId, startDate: $startDate) {\n      id\n    }\n  }\n"): (typeof documents)["\n  mutation CreateLease($applicationId: ID!, $startDate: String!) {\n    createLease(applicationId: $applicationId, startDate: $startDate) {\n      id\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query UnitToApply($id: ID!) {\n    unit(id: $id) {\n      id\n      label\n      propertyName\n      rent\n      status\n      property {\n        id\n        applicationFee\n        minCreditScore\n        minIncomeMultiple\n      }\n    }\n  }\n"): (typeof documents)["\n  query UnitToApply($id: ID!) {\n    unit(id: $id) {\n      id\n      label\n      propertyName\n      rent\n      status\n      property {\n        id\n        applicationFee\n        minCreditScore\n        minIncomeMultiple\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation SubmitApplication($input: ApplicationInput!) {\n    submitApplication(input: $input) {\n      id\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation SubmitApplication($input: ApplicationInput!) {\n    submitApplication(input: $input) {\n      id\n      status\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation PayFee($applicationId: ID!) {\n    payApplicationFee(applicationId: $applicationId) {\n      id\n      status\n      checkoutUrl\n    }\n  }\n"): (typeof documents)["\n  mutation PayFee($applicationId: ID!) {\n    payApplicationFee(applicationId: $applicationId) {\n      id\n      status\n      checkoutUrl\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query AvailableUnits {\n    availableUnits {\n      id\n      label\n      propertyName\n      address\n      bedrooms\n      bathrooms\n      rent\n      deposit\n      property {\n        id\n        applicationFee\n      }\n    }\n  }\n"): (typeof documents)["\n  query AvailableUnits {\n    availableUnits {\n      id\n      label\n      propertyName\n      address\n      bedrooms\n      bathrooms\n      rent\n      deposit\n      property {\n        id\n        applicationFee\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Lease($id: ID!) {\n    lease(id: $id) {\n      id\n      unitLabel\n      status\n      rent\n      deposit\n      firstRent\n      startDate\n      endDate\n      holdExpiresAt\n      documentUrl\n      documentHash\n      signedDocumentUrl\n      nextRentDate\n      hasInspectionPin\n      moveOutDate\n      vacatedOn\n      refundDeadline\n      refundRef\n      receiptUrl\n      alert\n      rentDue\n      depositDue\n      signers {\n        name\n        email\n        signedAt\n      }\n      settlement {\n        deposit\n        totalDeductions\n        withheld\n        refund\n        excess\n      }\n      deductions {\n        room\n        item\n        description\n        amount\n      }\n      checklist {\n        room\n        items\n      }\n      comparison {\n        room\n        item\n        before\n        after\n        worsened\n      }\n      photos {\n        id\n        phase\n        room\n        item\n        url\n      }\n      payments {\n        id\n        purpose\n        total\n        status\n        createdAt\n        note\n      }\n      ledger {\n        id\n        date\n        memo\n        lines {\n          account\n          amount\n        }\n      }\n      balances {\n        account\n        amount\n      }\n    }\n  }\n"): (typeof documents)["\n  query Lease($id: ID!) {\n    lease(id: $id) {\n      id\n      unitLabel\n      status\n      rent\n      deposit\n      firstRent\n      startDate\n      endDate\n      holdExpiresAt\n      documentUrl\n      documentHash\n      signedDocumentUrl\n      nextRentDate\n      hasInspectionPin\n      moveOutDate\n      vacatedOn\n      refundDeadline\n      refundRef\n      receiptUrl\n      alert\n      rentDue\n      depositDue\n      signers {\n        name\n        email\n        signedAt\n      }\n      settlement {\n        deposit\n        totalDeductions\n        withheld\n        refund\n        excess\n      }\n      deductions {\n        room\n        item\n        description\n        amount\n      }\n      checklist {\n        room\n        items\n      }\n      comparison {\n        room\n        item\n        before\n        after\n        worsened\n      }\n      photos {\n        id\n        phase\n        room\n        item\n        url\n      }\n      payments {\n        id\n        purpose\n        total\n        status\n        createdAt\n        note\n      }\n      ledger {\n        id\n        date\n        memo\n        lines {\n          account\n          amount\n        }\n      }\n      balances {\n        account\n        amount\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Sign($input: SignInput!) {\n    signLease(input: $input) {\n      id\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation Sign($input: SignInput!) {\n    signLease(input: $input) {\n      id\n      status\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation PayMoveIn($leaseId: ID!) {\n    payMoveInCosts(leaseId: $leaseId) {\n      id\n      checkoutUrl\n    }\n  }\n"): (typeof documents)["\n  mutation PayMoveIn($leaseId: ID!) {\n    payMoveInCosts(leaseId: $leaseId) {\n      id\n      checkoutUrl\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation PayBalance($leaseId: ID!) {\n    payBalance(leaseId: $leaseId) {\n      id\n      checkoutUrl\n    }\n  }\n"): (typeof documents)["\n  mutation PayBalance($leaseId: ID!) {\n    payBalance(leaseId: $leaseId) {\n      id\n      checkoutUrl\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation InspectionPin($leaseId: ID!) {\n    issueInspectionPin(leaseId: $leaseId) {\n      pin\n      expiresAt\n    }\n  }\n"): (typeof documents)["\n  mutation InspectionPin($leaseId: ID!) {\n    issueInspectionPin(leaseId: $leaseId) {\n      pin\n      expiresAt\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation NewPin($leaseId: ID!) {\n    newDoorPin(leaseId: $leaseId) {\n      pin\n    }\n  }\n"): (typeof documents)["\n  mutation NewPin($leaseId: ID!) {\n    newDoorPin(leaseId: $leaseId) {\n      pin\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveIn($leaseId: ID!, $items: [InspectionItemInput!]!) {\n    submitMoveInInspection(leaseId: $leaseId, items: $items) {\n      pin\n      lease {\n        id\n        status\n      }\n    }\n  }\n"): (typeof documents)["\n  mutation MoveIn($leaseId: ID!, $items: [InspectionItemInput!]!) {\n    submitMoveInInspection(leaseId: $leaseId, items: $items) {\n      pin\n      lease {\n        id\n        status\n      }\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation Notice($leaseId: ID!, $moveOutDate: String!) {\n    giveNotice(leaseId: $leaseId, moveOutDate: $moveOutDate) {\n      id\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation Notice($leaseId: ID!, $moveOutDate: String!) {\n    giveNotice(leaseId: $leaseId, moveOutDate: $moveOutDate) {\n      id\n      status\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation MoveOut($leaseId: ID!, $vacatedOn: String!, $items: [InspectionItemInput!]!) {\n    submitMoveOutInspection(leaseId: $leaseId, vacatedOn: $vacatedOn, items: $items) {\n      id\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation MoveOut($leaseId: ID!, $vacatedOn: String!, $items: [InspectionItemInput!]!) {\n    submitMoveOutInspection(leaseId: $leaseId, vacatedOn: $vacatedOn, items: $items) {\n      id\n      status\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation RecordRefund($leaseId: ID!, $reference: String!) {\n    recordRefund(leaseId: $leaseId, reference: $reference) {\n      id\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation RecordRefund($leaseId: ID!, $reference: String!) {\n    recordRefund(leaseId: $leaseId, reference: $reference) {\n      id\n      status\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  query Manage {\n    applications(status: NEEDS_REVIEW) {\n      id\n      unitLabel\n      status\n      applicant {\n        name\n      }\n    }\n    deposits: leases(statuses: [DEPOSIT_REVIEW, REFUND_PENDING]) {\n      id\n      unitLabel\n      status\n      refundDeadline\n    }\n    current: leases(\n      statuses: [PENDING_SIGNATURE, PENDING_PAYMENT, PAYMENT_PROCESSING, READY_FOR_MOVE_IN, ACTIVE, NOTICE_GIVEN]\n    ) {\n      id\n      unitLabel\n      status\n      alert\n      signers {\n        name\n      }\n    }\n    units {\n      id\n      label\n      propertyName\n      rent\n      deposit\n      status\n    }\n    properties {\n      id\n      name\n      state\n      depositReturnDays\n    }\n  }\n"): (typeof documents)["\n  query Manage {\n    applications(status: NEEDS_REVIEW) {\n      id\n      unitLabel\n      status\n      applicant {\n        name\n      }\n    }\n    deposits: leases(statuses: [DEPOSIT_REVIEW, REFUND_PENDING]) {\n      id\n      unitLabel\n      status\n      refundDeadline\n    }\n    current: leases(\n      statuses: [PENDING_SIGNATURE, PENDING_PAYMENT, PAYMENT_PROCESSING, READY_FOR_MOVE_IN, ACTIVE, NOTICE_GIVEN]\n    ) {\n      id\n      unitLabel\n      status\n      alert\n      signers {\n        name\n      }\n    }\n    units {\n      id\n      label\n      propertyName\n      rent\n      deposit\n      status\n    }\n    properties {\n      id\n      name\n      state\n      depositReturnDays\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddProperty($input: PropertyInput!) {\n    createProperty(input: $input) {\n      id\n    }\n  }\n"): (typeof documents)["\n  mutation AddProperty($input: PropertyInput!) {\n    createProperty(input: $input) {\n      id\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation AddUnit($input: UnitInput!) {\n    createUnit(input: $input) {\n      id\n    }\n  }\n"): (typeof documents)["\n  mutation AddUnit($input: UnitInput!) {\n    createUnit(input: $input) {\n      id\n    }\n  }\n"];
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n  mutation ListAgain($unitId: ID!) {\n    listUnitAgain(unitId: $unitId) {\n      id\n      status\n    }\n  }\n"): (typeof documents)["\n  mutation ListAgain($unitId: ID!) {\n    listUnitAgain(unitId: $unitId) {\n      id\n      status\n    }\n  }\n"];

export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}

export type DocumentType<TDocumentNode extends DocumentNode<any, any>> = TDocumentNode extends DocumentNode<  infer TType,  any>  ? TType  : never;