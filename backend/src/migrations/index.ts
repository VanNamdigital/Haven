import { MultiPartyCde2190000000000 } from './2190000000000-MultiPartyCde';
import { ProjectDirectory2160000000000 } from './2160000000000-ProjectDirectory';
import { VnConstructionCde2170000000000 } from './2170000000000-VnConstructionCde';
import { CdePresentationLocalization2180000000000 } from './2180000000000-CdePresentationLocalization';
import { QuarantineCleanup2050000000000 } from './2050000000000-QuarantineCleanup';
import { GovernanceReconciliationCases2120000000000 } from './2120000000000-GovernanceReconciliationCases';
import { Iso19650FunctionalProfile2130000000000 } from './2130000000000-Iso19650FunctionalProfile';
import { AdvancedInformationManagement2140000000000 } from './2140000000000-AdvancedInformationManagement';
import { Iso19650PresetLocalization2150000000000 } from './2150000000000-Iso19650PresetLocalization';
import { InitialSchema1710000000000 } from './1710000000000-InitialSchema';
import { FileDerivatives2020000000000 } from './2020000000000-FileDerivatives';
import { AuditChainIntegrity2030000000000 } from './2030000000000-AuditChainIntegrity';
import { VersionRetentionCleanup2040000000000 } from './2040000000000-VersionRetentionCleanup';
import { EnterpriseSecurityFields1720000000000 } from './1720000000000-EnterpriseSecurityFields';
import { WorkspaceSharingPolicy1730000000000 } from './1730000000000-WorkspaceSharingPolicy';
import { EnterpriseAdminLifecycleQuotaRetention1740000000000 } from './1740000000000-EnterpriseAdminLifecycleQuotaRetention';
import { KeycloakSessionsPreviewPipeline1750000000000 } from './1750000000000-KeycloakSessionsPreviewPipeline';
import { StorageReservations1760000000000 } from './1760000000000-StorageReservations';
import { SpecialAccessRequests1770000000000 } from './1770000000000-SpecialAccessRequests';
import { IssuesCommentsModule1780000000000 } from './1780000000000-IssuesCommentsModule';
import { TaskWorkflowEngines1790000000000 } from './1790000000000-TaskWorkflowEngines';
import { PersonalStoragePools1800000000000 } from './1800000000000-PersonalStoragePools';
import { WorkflowStepInstanceVersion1810000000000 } from './1810000000000-WorkflowStepInstanceVersion';
import { WorkflowProductionIntegrity1820000000000 } from './1820000000000-WorkflowProductionIntegrity';
import { WorkspaceDocumentLinks1830000000000 } from './1830000000000-WorkspaceDocumentLinks';
import { ModelProgressTracking1840000000000 } from './1840000000000-ModelProgressTracking';
import { WorkspaceBootstrapAndFileComments1850000000000 } from './1850000000000-WorkspaceBootstrapAndFileComments';
import { PublicLinkPasswordLockout1860000000000 } from './1860000000000-PublicLinkPasswordLockout';
import { FileAcl1870000000000 } from './1870000000000-FileAcl';
import { TransmittalModule1880000000000 } from './1880000000000-TransmittalModule';
import { TransmittalAuditColumns1890000000000 } from './1890000000000-TransmittalAuditColumns';
import { CapabilityControlFoundation1900000000000 } from './1900000000000-CapabilityControlFoundation';
import { WorkflowTemplateVersioning1910000000000 } from './1910000000000-WorkflowTemplateVersioning';
import { ProtectTransmittalVersionReferences1920000000000 } from './1920000000000-ProtectTransmittalVersionReferences';
import { PlatformTransactionalOutbox1930000000000 } from './1930000000000-PlatformTransactionalOutbox';
import { SystemSettings1940000000000 } from './1940000000000-SystemSettings';
import { CreateMetadataSchemaTables1950000000000 } from './1950000000000-CreateMetadataSchemaTables';
import { CreatePresetEngineTables1960000000000 } from './1960000000000-CreatePresetEngineTables';
import { SeedDefaultPresets1970000000000 } from './1970000000000-SeedDefaultPresets';
import { UpdateIso19650PresetSchema1970000000001 } from './1970000000001-UpdateIso19650PresetSchema';
import { CreateApprovalAndESignTables1980000000000 } from './1980000000000-CreateApprovalAndESignTables';
import { CreateSearchIndexTables1990000000000 } from './1990000000000-CreateSearchIndexTables';
import { SearchDocumentUniqueness2060000000000 } from './2060000000000-SearchDocumentUniqueness';
import { PreserveWorkspaceAuditHashes2000000000000 } from './2000000000000-PreserveWorkspaceAuditHashes';
import { SafeTrashPurge2010000000000 } from './2010000000000-SafeTrashPurge';
import { pluginMigrations } from '../generated/plugin-migrations.registry';
import { WatermarkDeliveryIdentity2070000000000 } from './2070000000000-WatermarkDeliveryIdentity';
import { PluginReleaseCandidates2080000000000 } from './2080000000000-PluginReleaseCandidates';
import { ScanTransfersAndSigningReferences2090000000000 } from './2090000000000-ScanTransfersAndSigningReferences';
import { ObjectCleanupLedger2100000000000 } from './2100000000000-ObjectCleanupLedger';
import { EmailOutboxAndReleaseBuilds2110000000000 } from './2110000000000-EmailOutboxAndReleaseBuilds';

/** Single migration source for CLI and Nest runtime; excludes test files. */
export const MIGRATIONS = [
  InitialSchema1710000000000,
  EnterpriseSecurityFields1720000000000,
  WorkspaceSharingPolicy1730000000000,
  EnterpriseAdminLifecycleQuotaRetention1740000000000,
  KeycloakSessionsPreviewPipeline1750000000000,
  StorageReservations1760000000000,
  SpecialAccessRequests1770000000000,
  IssuesCommentsModule1780000000000,
  TaskWorkflowEngines1790000000000,
  PersonalStoragePools1800000000000,
  WorkflowStepInstanceVersion1810000000000,
  WorkflowProductionIntegrity1820000000000,
  WorkspaceDocumentLinks1830000000000,
  ModelProgressTracking1840000000000,
  WorkspaceBootstrapAndFileComments1850000000000,
  PublicLinkPasswordLockout1860000000000,
  FileAcl1870000000000,
  TransmittalModule1880000000000,
  TransmittalAuditColumns1890000000000,
  CapabilityControlFoundation1900000000000,
  WorkflowTemplateVersioning1910000000000,
  ProtectTransmittalVersionReferences1920000000000,
  PlatformTransactionalOutbox1930000000000,
  SystemSettings1940000000000,
  CreateMetadataSchemaTables1950000000000,
  CreatePresetEngineTables1960000000000,
  SeedDefaultPresets1970000000000,
  UpdateIso19650PresetSchema1970000000001,
  CreateApprovalAndESignTables1980000000000,
  CreateSearchIndexTables1990000000000,
  PreserveWorkspaceAuditHashes2000000000000,
  SafeTrashPurge2010000000000,
  FileDerivatives2020000000000,
  AuditChainIntegrity2030000000000,
  VersionRetentionCleanup2040000000000,
  QuarantineCleanup2050000000000,
  SearchDocumentUniqueness2060000000000,
  WatermarkDeliveryIdentity2070000000000,
  PluginReleaseCandidates2080000000000,
  ScanTransfersAndSigningReferences2090000000000,
  ObjectCleanupLedger2100000000000,
  EmailOutboxAndReleaseBuilds2110000000000,
  GovernanceReconciliationCases2120000000000,
  Iso19650FunctionalProfile2130000000000,
  AdvancedInformationManagement2140000000000,
  Iso19650PresetLocalization2150000000000,
  ProjectDirectory2160000000000,
  VnConstructionCde2170000000000,
  CdePresentationLocalization2180000000000,
  MultiPartyCde2190000000000,
  ...pluginMigrations,
];
