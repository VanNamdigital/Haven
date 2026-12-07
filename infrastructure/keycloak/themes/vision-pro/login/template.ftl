<#import "footer.ftl" as loginFooter>
<#macro registrationLayout bodyClass="" displayInfo=false displayMessage=true displayRequiredFields=false>
<!DOCTYPE html>
<html class="${properties.kcHtmlClass!}" lang="${lang}"<#if realm.internationalizationEnabled> dir="${(locale.rtl)?then('rtl','ltr')}"</#if>>

<head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <meta name="robots" content="noindex, nofollow">

    <title>${msg("loginTitle","HAVEN · Spatial Workspace")}</title>
    <link rel="icon" href="${url.resourcesPath}/img/favicon.ico" />

    <!-- Uses locally available system fonts. -->

    <#if properties.stylesCommon?has_content>
        <#list properties.stylesCommon?split(' ') as style>
            <link href="${url.resourcesCommonPath}/${style}" rel="stylesheet" />
        </#list>
    </#if>
    <#if properties.styles?has_content>
        <#list properties.styles?split(' ') as style>
            <link href="${url.resourcesPath}/${style}" rel="stylesheet" />
        </#list>
    </#if>
    <#if properties.scripts?has_content>
        <#list properties.scripts?split(' ') as script>
            <script src="${url.resourcesPath}/${script}" type="text/javascript"></script>
        </#list>
    </#if>

    <script type="importmap">
        {
            "imports": {
                "rfc4648": "${url.resourcesCommonPath}/vendor/rfc4648/rfc4648.js"
            }
        }
    </script>
    <script src="${url.resourcesPath}/js/menu-button-links.js" type="module"></script>
    <#if scripts??>
        <#list scripts as script>
            <script src="${script}" type="text/javascript"></script>
        </#list>
    </#if>
    <script type="module">
        import { startSessionPolling } from "${url.resourcesPath}/js/authChecker.js";
        startSessionPolling("${url.ssoLoginInOtherTabsUrl?no_esc}");
    </script>
    <#if authenticationSession??>
        <script type="module">
            import { checkAuthSession } from "${url.resourcesPath}/js/authChecker.js";
            checkAuthSession("${authenticationSession.authSessionIdHash}");
        </script>
    </#if>
</head>

<body class="vp-body day-mode" id="vpBody">
    <!-- Spatial Viewport & Ambient Background -->
    <div class="vp-spatial-viewport">
        <!-- Ambient Animated Blobs & Space Glow -->
        <div class="vp-ambient-bg" aria-hidden="true">
            <div class="vp-blob vp-blob-1"></div>
            <div class="vp-blob vp-blob-2"></div>
            <div class="vp-blob vp-blob-3"></div>
            <div class="vp-space-grid"></div>
            <div class="vp-stars" id="vpStars"></div>
            <div class="vp-vignette"></div>
        </div>

        <!-- 3D Perspective Stage -->
        <div class="vp-scene" id="vpScene">
            <!-- Haven Spatial Glass Card -->
            <div class="vp-card" id="vpCard">
                <!-- Specular edge reflection -->
                <div class="vp-card-rim"></div>

                <!-- LEFT COLUMN: Spatial Visual Container with Owl (Swapped per user instruction) -->
                <div class="vp-visual-col">
                    <div class="vp-visual-frame" id="vpVisualFrame">
                        <!-- Frame Specular Edge -->
                        <div class="vp-frame-glass-rim"></div>

                        <!-- Environmental Atmosphere inside Frame -->
                        <div class="vp-frame-backdrop">
                            <!-- Day clouds / sun rays -->
                            <div class="vp-day-atmosphere">
                                <div class="vp-cloud vp-cloud-1"></div>
                                <div class="vp-cloud vp-cloud-2"></div>
                                <div class="vp-sun-glow"></div>
                            </div>
                            <!-- Night celestial nebula / moon glow -->
                            <div class="vp-night-atmosphere">
                                <div class="vp-nebula-glow"></div>
                                <div class="vp-moon-crescent"></div>
                                <div class="vp-celestial-stars"></div>
                            </div>
                        </div>

                        <!-- Sleep Floating Zzz Particles -->
                        <div class="vp-zzz-container" id="vpZzzContainer" aria-hidden="true">
                            <span class="vp-zzz z1">Z</span>
                            <span class="vp-zzz z2">z</span>
                            <span class="vp-zzz z3">z</span>
                        </div>

                        <!-- THE INTERACTIVE OWL SVG -->
                        <div class="vp-owl-container" id="vpOwlContainer">
                            <svg class="vp-owl-svg" viewBox="0 0 340 400" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <defs>
                                    <!-- Gradients for Owl and Environment -->
                                    <linearGradient id="bodyGradDay" x1="170" y1="110" x2="170" y2="340" gradientUnits="userSpaceOnUse">
                                        <stop offset="0%" stop-color="#93c5fd" stop-opacity="0.95" />
                                        <stop offset="60%" stop-color="#60a5fa" stop-opacity="0.9" />
                                        <stop offset="100%" stop-color="#3b82f6" stop-opacity="0.95" />
                                    </linearGradient>
                                    <linearGradient id="bodyGradNight" x1="170" y1="110" x2="170" y2="340" gradientUnits="userSpaceOnUse">
                                        <stop offset="0%" stop-color="#312e81" stop-opacity="0.98" />
                                        <stop offset="50%" stop-color="#1e1b4b" stop-opacity="0.95" />
                                        <stop offset="100%" stop-color="#0f172a" stop-opacity="0.98" />
                                    </linearGradient>
                                    <linearGradient id="chestGradDay" x1="170" y1="180" x2="170" y2="310" gradientUnits="userSpaceOnUse">
                                        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.9" />
                                        <stop offset="100%" stop-color="#dbeafe" stop-opacity="0.75" />
                                    </linearGradient>
                                    <linearGradient id="chestGradNight" x1="170" y1="180" x2="170" y2="310" gradientUnits="userSpaceOnUse">
                                        <stop offset="0%" stop-color="#4338ca" stop-opacity="0.7" />
                                        <stop offset="100%" stop-color="#1e1b4b" stop-opacity="0.85" />
                                    </linearGradient>
                                    <linearGradient id="perchGrad" x1="50" y1="340" x2="290" y2="340" gradientUnits="userSpaceOnUse">
                                        <stop offset="0%" stop-color="#60a5fa" stop-opacity="0.1" />
                                        <stop offset="50%" stop-color="#a78bfa" stop-opacity="0.6" />
                                        <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.1" />
                                    </linearGradient>
                                    <radialGradient id="irisGrad" cx="50%" cy="50%" r="50%">
                                        <stop offset="0%" stop-color="#38bdf8" />
                                        <stop offset="65%" stop-color="#6366f1" />
                                        <stop offset="100%" stop-color="#4338ca" />
                                    </radialGradient>
                                    <radialGradient id="amberIrisGrad" cx="50%" cy="50%" r="50%">
                                        <stop offset="0%" stop-color="#fde047" />
                                        <stop offset="65%" stop-color="#f59e0b" />
                                        <stop offset="100%" stop-color="#d97706" />
                                    </radialGradient>
                                    <filter id="glowFilter" x="-20%" y="-20%" width="140%" height="140%">
                                        <feGaussianBlur stdDeviation="6" result="blur" />
                                        <feComposite in="SourceGraphic" in2="blur" operator="over" />
                                    </filter>
                                    <linearGradient id="medallionGrad" x1="156" y1="250" x2="184" y2="278" gradientUnits="userSpaceOnUse">
                                        <stop offset="0%" stop-color="#3b82f6" />
                                        <stop offset="100%" stop-color="#8b5cf6" />
                                    </linearGradient>
                                </defs>

                                <!-- Floating Glass Perch / Branch -->
                                <g id="owlPerch" class="owl-perch">
                                    <rect x="70" y="336" width="200" height="12" rx="6" fill="url(#perchGrad)" />
                                    <!-- Glass rim shine on perch -->
                                    <line x1="80" y1="337" x2="260" y2="337" stroke="rgba(255,255,255,0.7)" stroke-width="1.5" stroke-linecap="round" />
                                    <!-- Ambient glow under branch -->
                                    <ellipse cx="170" cy="344" rx="80" ry="10" fill="#818cf8" opacity="0.3" filter="url(#glowFilter)" />
                                    <!-- Owl Talons / Feet -->
                                    <path d="M142 334 C142 342, 148 342, 148 334 M150 333 C150 343, 156 343, 156 333" stroke="#f59e0b" stroke-width="4" stroke-linecap="round" />
                                    <path d="M184 334 C184 342, 190 342, 190 334 M192 333 C192 343, 198 343, 198 333" stroke="#f59e0b" stroke-width="4" stroke-linecap="round" />
                                </g>

                                <!-- Owl Body & Wings -->
                                <g id="owlBodyGroup" class="owl-body-group">
                                    <!-- Tail feathers -->
                                    <path d="M152 320 L170 355 L188 320 Z" fill="#2563eb" opacity="0.8" class="owl-tail" />
                                    <!-- Main Body -->
                                    <path d="M105 210 C105 155, 235 155, 235 210 C235 285, 220 335, 170 335 C120 335, 105 285, 105 210 Z"
                                          class="owl-body-mesh" />
                                    <!-- Chest Feathers (Animated Breathing) -->
                                    <path id="owlChest" class="owl-chest"
                                          d="M125 210 C125 175, 215 175, 215 210 C215 268, 202 308, 170 308 C138 308, 125 268, 125 210 Z" />
                                    <!-- Subtle Feather Fluffs on Chest -->
                                    <path d="M155 230 Q170 240 185 230" stroke="rgba(255,255,255,0.4)" stroke-width="2" stroke-linecap="round" fill="none" class="owl-chest-accent" />
                                    <path d="M150 255 Q170 268 190 255" stroke="rgba(255,255,255,0.35)" stroke-width="2" stroke-linecap="round" fill="none" class="owl-chest-accent" />
                                    <path d="M156 280 Q170 290 184 280" stroke="rgba(255,255,255,0.3)" stroke-width="2" stroke-linecap="round" fill="none" class="owl-chest-accent" />
                                    <!-- Haven Guardian Medallion on Owl's Chest -->
                                    <g id="havenOwlMedallion" class="haven-owl-medallion">
                                        <path d="M154 246 Q170 260 186 246" stroke="rgba(253, 230, 138, 0.75)" stroke-width="1.6" stroke-linecap="round" fill="none" />
                                        <circle cx="170" cy="264" r="13" fill="url(#medallionGrad)" stroke="rgba(255, 255, 255, 0.7)" stroke-width="1.2" />
                                        <ellipse cx="170" cy="257" rx="8" ry="3.5" fill="rgba(255, 255, 255, 0.45)" />
                                        <path d="M165 259 V269 M175 259 V269 M165 264 H175" stroke="#ffffff" stroke-width="2" stroke-linecap="round" />
                                    </g>
                                    <!-- Wings (Left & Right) -->
                                    <path d="M106 200 C98 245, 108 300, 138 318 C124 290, 118 240, 120 200 Z" class="owl-wing owl-wing-left" />
                                    <path d="M234 200 C242 245, 232 300, 202 318 C216 290, 222 240, 220 200 Z" class="owl-wing owl-wing-right" />
                                </g>

                                <!-- Owl Head Group (Can rotate & tilt tracking mouse) -->
                                <g id="owlHead" class="owl-head">
                                    <!-- Left Ear Feather Tuft -->
                                    <path d="M112 145 C102 110, 108 92, 116 80 C122 100, 132 120, 138 135 Z" class="owl-ear-tuft" />
                                    <!-- Right Ear Feather Tuft -->
                                    <path d="M228 145 C238 110, 232 92, 224 80 C218 100, 208 120, 202 135 Z" class="owl-ear-tuft" />
                                    <!-- Head Shape -->
                                    <ellipse cx="170" cy="150" rx="66" ry="58" class="owl-head-mesh" />
                                    <!-- Facial Discs -->
                                    <circle cx="134" cy="148" r="30" class="owl-face-disc" />
                                    <circle cx="206" cy="148" r="30" class="owl-face-disc" />

                                    <!-- SLEEPING EYES STATE (Default Day Mode) -->
                                    <g id="owlEyesSleep" class="owl-eyes-sleep">
                                        <!-- Left curved sleeping eyelid -->
                                        <path d="M116 150 Q134 165 152 150" stroke="#475569" stroke-width="4.5" stroke-linecap="round" fill="none" class="owl-sleep-lash" />
                                        <!-- Gentle eyelash details -->
                                        <path d="M125 156 L121 163" stroke="#475569" stroke-width="3" stroke-linecap="round" class="owl-sleep-lash" />
                                        <path d="M134 158 L134 166" stroke="#475569" stroke-width="3" stroke-linecap="round" class="owl-sleep-lash" />
                                        <path d="M143 156 L147 163" stroke="#475569" stroke-width="3" stroke-linecap="round" class="owl-sleep-lash" />

                                        <!-- Right curved sleeping eyelid -->
                                        <path d="M188 150 Q206 165 224 150" stroke="#475569" stroke-width="4.5" stroke-linecap="round" fill="none" class="owl-sleep-lash" />
                                        <!-- Gentle eyelash details -->
                                        <path d="M197 156 L193 163" stroke="#475569" stroke-width="3" stroke-linecap="round" class="owl-sleep-lash" />
                                        <path d="M206 158 L206 166" stroke="#475569" stroke-width="3" stroke-linecap="round" class="owl-sleep-lash" />
                                        <path d="M215 156 L219 163" stroke="#475569" stroke-width="3" stroke-linecap="round" class="owl-sleep-lash" />
                                    </g>

                                    <!-- AWAKE EYES STATE (Activated in Night Mode) -->
                                    <g id="owlEyesAwake" class="owl-eyes-awake">
                                        <!-- Left Eye Socket -->
                                        <circle cx="134" cy="148" r="24" fill="#0f172a" stroke="rgba(255,255,255,0.4)" stroke-width="1.5" />
                                        <!-- Left Iris with glow -->
                                        <circle cx="134" cy="148" r="21" fill="url(#irisGrad)" class="owl-iris" filter="url(#glowFilter)" />
                                        <!-- Left Pupil (Tracks cursor coordinates) -->
                                        <g id="owlPupilLeft" class="owl-pupil">
                                            <circle cx="134" cy="148" r="11" fill="#05070e" />
                                            <!-- Specular light reflections -->
                                            <circle cx="138" cy="143" r="4" fill="#ffffff" opacity="0.95" />
                                            <circle cx="130" cy="152" r="1.8" fill="#ffffff" opacity="0.7" />
                                        </g>

                                        <!-- Right Eye Socket -->
                                        <circle cx="206" cy="148" r="24" fill="#0f172a" stroke="rgba(255,255,255,0.4)" stroke-width="1.5" />
                                        <!-- Right Iris with glow -->
                                        <circle cx="206" cy="148" r="21" fill="url(#irisGrad)" class="owl-iris" filter="url(#glowFilter)" />
                                        <!-- Right Pupil (Tracks cursor coordinates) -->
                                        <g id="owlPupilRight" class="owl-pupil">
                                            <circle cx="206" cy="148" r="11" fill="#05070e" />
                                            <!-- Specular light reflections -->
                                            <circle cx="210" cy="143" r="4" fill="#ffffff" opacity="0.95" />
                                            <circle cx="202" cy="152" r="1.8" fill="#ffffff" opacity="0.7" />
                                        </g>

                                        <!-- Blinking Eyelid Overlay for natural blink animation -->
                                        <g id="owlBlinkOverlay" class="owl-blink-overlay">
                                            <ellipse cx="134" cy="148" rx="25" ry="0" fill="#1e1b4b" class="owl-blink-lid" />
                                            <ellipse cx="206" cy="148" rx="25" ry="0" fill="#1e1b4b" class="owl-blink-lid" />
                                        </g>
                                    </g>

                                    <!-- Beak -->
                                    <path d="M165 152 L175 152 L170 168 Z" fill="#f59e0b" stroke="#d97706" stroke-width="1" stroke-linejoin="round" class="owl-beak" />
                                    <!-- Tiny Beak Specular Highlight -->
                                    <ellipse cx="170" cy="154" rx="2" ry="1" fill="#fde68a" />
                                </g>
                            </svg>
                        </div>

                        <!-- Vision Pro Spatial Badge in Frame -->
                        <div class="vp-spatial-chip">
                            <span class="vp-chip-dot"></span>
                            <span class="vp-chip-brand">HAVEN</span>
                            <span class="vp-chip-sep">·</span>
                            <span class="vp-chip-text" id="vpChipStatus">Day Ambient · Sleeping</span>
                        </div>
                    </div>
                </div>

                <!-- RIGHT COLUMN: Spatial Login Area (Swapped per user instruction) -->
                <div class="vp-form-col">
                    <div class="vp-form-wrapper">
                        <!-- Brand Identity / Header with Masterpiece Haven Logo -->
                        <div class="vp-brand-header">
                            <div class="vp-logo-icon">
                                <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
                                    <defs>
                                        <linearGradient id="havenSquircleGrad" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
                                            <stop offset="0%" stop-color="#1d4ed8" />
                                            <stop offset="50%" stop-color="#3b82f6" />
                                            <stop offset="100%" stop-color="#7c3aed" />
                                        </linearGradient>
                                        <linearGradient id="havenWingGrad" x1="14" y1="14" x2="34" y2="34" gradientUnits="userSpaceOnUse">
                                            <stop offset="0%" stop-color="#38bdf8" />
                                            <stop offset="100%" stop-color="#c084fc" />
                                        </linearGradient>
                                        <linearGradient id="havenShine" x1="0" y1="0" x2="0" y2="24" gradientUnits="userSpaceOnUse">
                                            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.35" />
                                            <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
                                        </linearGradient>
                                    </defs>
                                    <!-- Haven Frosted Glass Squircle Container -->
                                    <rect x="2" y="2" width="44" height="44" rx="14" fill="url(#havenSquircleGrad)" stroke="rgba(255,255,255,0.4)" stroke-width="1.2" />
                                    <!-- Top specular reflection rim -->
                                    <rect x="3" y="3" width="42" height="20" rx="13" fill="url(#havenShine)" />
                                    
                                    <!-- HAVEN ICONOGRAPHY: H Monogram + Guardian Owl Wings -->
                                    <!-- Left Pillar of H -->
                                    <path d="M14 13.5 C14 12, 15 11, 16.5 11 C18 11, 19 12, 19 13.5 V34.5 C19 36, 18 37, 16.5 37 C15 37, 14 36, 14 34.5 Z" fill="#ffffff" />
                                    <!-- Right Pillar of H -->
                                    <path d="M29 13.5 C29 12, 30 11, 31.5 11 C33 11, 34 12, 34 13.5 V34.5 C34 36, 33 37, 31.5 37 C30 37, 29 36, 29 34.5 Z" fill="#ffffff" />
                                    <!-- Crossbar Arch & Guardian Wings -->
                                    <path d="M18 24 C19.5 20.5, 21.5 18.5, 24 18.5 C26.5 18.5, 28.5 20.5, 30 24 C28.5 27.5, 26.5 29.5, 24 29.5 C21.5 29.5, 19.5 27.5, 18 24 Z" fill="url(#havenWingGrad)" />
                                    <!-- Central Beacon Core Diamond -->
                                    <polygon points="24,20 26.8,24 24,28 21.2,24" fill="#ffffff" filter="drop-shadow(0 0 3px #38bdf8)" />
                                    <!-- Twin Luminous Wisdom Eyes -->
                                    <circle cx="20.5" cy="23.8" r="1.5" fill="#ffffff" />
                                    <circle cx="27.5" cy="23.8" r="1.5" fill="#ffffff" />
                                </svg>
                            </div>
                            <div class="vp-brand-text">
                                <span class="vp-brand-name">HAVEN</span>
                                <span class="vp-brand-badge">WORKSPACE</span>
                            </div>
                        </div>

                        <!-- Title and Welcome Subtitle -->
                        <div class="vp-header-text">
                            <h1 class="vp-title"><#nested "header"></h1>
                            <p class="vp-subtitle">${msg("welcomeSubtitle", "Access your next-generation cloud workspace")}</p>
                        </div>

                        <!-- Notification / Error Messages -->
                        <#if displayMessage && message?has_content && (message.type != 'warning' || !isAppInitiatedAction??)>
                            <div class="vp-alert vp-alert-${message.type}" role="alert">
                                <div class="vp-alert-icon">
                                    <#if message.type = 'error'>
                                        <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" /></svg>
                                    <#elseif message.type = 'success'>
                                        <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" /></svg>
                                    <#else>
                                        <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd" /></svg>
                                    </#if>
                                </div>
                                <span class="vp-alert-message">${kcSanitize(message.summary)?no_esc}</span>
                            </div>
                        </#if>

                        <!-- Main Form Content -->
                        <div class="vp-form-body">
                            <#nested "form">
                        </div>

                        <!-- Try Another Way link if enabled -->
                        <#if auth?has_content && auth.showTryAnotherWayLink()>
                            <form id="kc-select-try-another-way-form" action="${url.loginAction}" method="post">
                                <div class="vp-try-another-way">
                                    <input type="hidden" name="tryAnotherWay" value="on"/>
                                    <a href="#" id="try-another-way" onclick="document.forms['kc-select-try-another-way-form'].submit();return false;">${msg("doTryAnotherWay")}</a>
                                </div>
                            </form>
                        </#if>

                        <!-- Social Providers (if present) -->
                        <#nested "socialProviders">

                        <!-- Registration / Info Footer -->
                        <#if displayInfo>
                            <div class="vp-info-footer">
                                <#nested "info">
                            </div>
                        </#if>
                    </div>
                </div>
            </div>
        </div>

        <!-- Haven source and license -->
        <div class="vp-footer-credit">
            <span>Developed by <a href="https://vannamdigital.top" target="_blank" rel="noopener noreferrer">VanNamDigital</a></span>
            <details style="margin-top:8px; text-transform:none">
                <summary>Giới thiệu &amp; giấy phép</summary>
                <p>Haven CE · Copyright 2026 Van Nam Digital and contributors.<br />AGPL-3.0-only · No warranty.</p>
                <a href="https://github.com/VanNamdigital/Haven" target="_blank" rel="noopener noreferrer">Source code</a>
                · <a href="https://github.com/VanNamdigital/Haven/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">License</a>
            </details>
        </div>
    </div>
</body>
</html>
</#macro>
