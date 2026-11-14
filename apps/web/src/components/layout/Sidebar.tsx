import {
    Activity,
    Code2,
    FileText,
    FolderKanban,
    Gauge,
    GitBranch,
    GitCompare,
    History,
    ScanSearch,
    Settings,
    ShieldCheck,
    SlidersHorizontal
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface SidebarProps {
    activeItem: string;
    onNavigate: (item: string) => void;
}

interface NavigationItem {
    label: string;
    icon: LucideIcon;
}

interface NavigationSection {
    title: string;
    items: NavigationItem[];
}

const navigationSections: NavigationSection[] = [
    {
        title: "WORKSPACE",
        items: [
            { label: "Overview", icon: Activity },
            { label: "Projects", icon: FolderKanban },
            { label: "Analysis History", icon: History }
        ]
    },
    {
        title: "CODE INTELLIGENCE",
        items: [
            { label: "Dependency Graph", icon: GitBranch },
            { label: "Impact Analysis", icon: ScanSearch },
            { label: "Code Comparison", icon: GitCompare }
        ]
    },
    {
        title: "INSIGHTS",
        items: [
            { label: "Risk Overview", icon: Gauge },
            { label: "Reports", icon: FileText }
        ]
    },
    {
        title: "SETTINGS",
        items: [
            { label: "Preferences", icon: SlidersHorizontal },
            { label: "Workspace Settings", icon: Settings }
        ]
    }
];

function Sidebar({
    activeItem,
    onNavigate
}: SidebarProps) {
    return (
        <aside className="sidebar">
            <div className="sidebar-brand">
                <div className="brand-icon">
                    <ShieldCheck size={23} />
                </div>

                <div>
                    <h1>ImpactLens</h1>
                    <span>CODE INTELLIGENCE</span>
                </div>
            </div>

            {navigationSections.map((section) => (
                <div className="sidebar-section" key={section.title}>
                    <span className="sidebar-section-title">
                        {section.title}
                    </span>

                    <nav
                        className="sidebar-navigation"
                        aria-label={section.title}
                    >
                        {section.items.map((item) => {
                            const Icon = item.icon;
                            const isActive = activeItem === item.label;

                            return (
                                <button
                                    key={item.label}
                                    type="button"
                                    className={`sidebar-nav-item ${
                                        isActive ? "active" : ""
                                    }`}
                                    aria-current={isActive ? "page" : undefined}
                                    onClick={() => onNavigate(item.label)}
                                >
                                    <Icon size={18} />
                                    <span>{item.label}</span>
                                </button>
                            );
                        })}
                    </nav>
                </div>
            ))}

            <div className="sidebar-bottom">
                <a
                    className="sidebar-github"
                    href="https://github.com/lastsepi/impactlens"
                    target="_blank"
                    rel="noreferrer"
                >
                    <Code2 size={17} />
                    <span>GitHub Repository</span>
                </a>

                <div className="sidebar-version">
                    <span className="version-dot" />
                    <span>ImpactLens v0.1.0</span>
                </div>
            </div>
        </aside>
    );
}

export default Sidebar;