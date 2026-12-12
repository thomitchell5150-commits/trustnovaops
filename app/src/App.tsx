import { Navigate, Route, Routes } from "react-router-dom";
import { useSession } from "./lib/session";
import { Layout } from "./components/Layout";
import { Spinner } from "./components/ui";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import EnterpriseRisk from "./pages/EnterpriseRisk";
import SecurityPosture from "./pages/SecurityPosture";
import Reports from "./pages/Reports";
import Assets from "./pages/Assets";
import Sentinel from "./pages/Sentinel";
import Agents from "./pages/Agents";
import AgentDetail from "./pages/AgentDetail";
import Threats from "./pages/Threats";
import Testing from "./pages/Testing";
import Warden from "./pages/Warden";
import WardenClassification from "./pages/WardenClassification";
import WardenDiscovery from "./pages/WardenDiscovery";
import WardenExposure from "./pages/WardenExposure";
import AccessPolicies from "./pages/AccessPolicies";
import Accord from "./pages/Accord";
import RiskRegister from "./pages/RiskRegister";
import Frameworks from "./pages/Frameworks";
import Controls from "./pages/Controls";
import Evidence from "./pages/Evidence";
import Policies from "./pages/Policies";
import Nova from "./pages/Nova";
import EventExplorer from "./pages/EventExplorer";
import AgentActivity from "./pages/AgentActivity";
import Investigations from "./pages/Investigations";
import InvestigationDetail from "./pages/InvestigationDetail";
import Remediation from "./pages/Remediation";
import TrustAssessments from "./pages/TrustAssessments";
import Readiness from "./pages/Readiness";
import Approvals from "./pages/Approvals";
import ResidualRisk from "./pages/ResidualRisk";
import Experience from "./pages/Experience";
import ExperienceRun from "./pages/ExperienceRun";
import Integrations from "./pages/Integrations";
import Users from "./pages/Users";
import Settings from "./pages/Settings";
import AuditLogs from "./pages/AuditLogs";

export default function App() {
  const { session } = useSession();
  if (!session) return <Spinner label="Checking session…" />;
  if (!session.authenticated) return <Routes><Route path="*" element={<Login />} /></Routes>;
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/login" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/risk" element={<EnterpriseRisk />} />
        <Route path="/posture" element={<SecurityPosture />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/assets" element={<Assets />} />
        <Route path="/sentinel" element={<Sentinel />} />
        <Route path="/agents" element={<Agents />} />
        <Route path="/agents/:id" element={<AgentDetail />} />
        <Route path="/threats" element={<Threats />} />
        <Route path="/testing" element={<Testing />} />
        <Route path="/incidents" element={<Investigations kind="incident" />} />
        <Route path="/warden" element={<Warden />} />
        <Route path="/warden/classification" element={<WardenClassification />} />
        <Route path="/warden/discovery" element={<WardenDiscovery />} />
        <Route path="/warden/exposure" element={<WardenExposure />} />
        <Route path="/warden/access-policies" element={<AccessPolicies />} />
        <Route path="/accord" element={<Accord />} />
        <Route path="/accord/risks" element={<RiskRegister />} />
        <Route path="/accord/frameworks" element={<Frameworks />} />
        <Route path="/accord/controls" element={<Controls />} />
        <Route path="/accord/evidence" element={<Evidence />} />
        <Route path="/accord/policies" element={<Policies />} />
        <Route path="/nova" element={<Nova />} />
        <Route path="/nova/events" element={<EventExplorer />} />
        <Route path="/nova/agent-activity" element={<AgentActivity />} />
        <Route path="/nova/investigations" element={<Investigations />} />
        <Route path="/nova/investigations/:id" element={<InvestigationDetail />} />
        <Route path="/nova/remediation" element={<Remediation />} />
        <Route path="/assurance/trust" element={<TrustAssessments />} />
        <Route path="/assurance/readiness" element={<Readiness />} />
        <Route path="/assurance/approvals" element={<Approvals />} />
        <Route path="/assurance/residual-risk" element={<ResidualRisk />} />
        <Route path="/experience" element={<Experience />} />
        <Route path="/experience/:n" element={<ExperienceRun />} />
        <Route path="/admin/integrations" element={<Integrations />} />
        <Route path="/admin/users" element={<Users />} />
        <Route path="/admin/settings" element={<Settings />} />
        <Route path="/admin/audit" element={<AuditLogs />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Layout>
  );
}
