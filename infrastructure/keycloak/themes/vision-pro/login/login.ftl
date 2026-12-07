<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('username','password') displayInfo=realm.password && realm.registrationAllowed && !registrationDisabled??; section>
    <#if section = "header">
        ${msg("loginAccountTitle", "Welcome back")}
    <#elseif section = "form">
        <div id="kc-form">
            <div id="kc-form-wrapper">
                <#if realm.password>
                    <form id="kc-form-login" class="vp-form" onsubmit="login.disabled = true; return true;" action="${url.loginAction}" method="post">
                        <#if !usernameHidden??>
                            <!-- Username / Email Field -->
                            <div class="vp-form-group">
                                <label for="username" class="vp-label">
                                    <span class="vp-label-icon">
                                        <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
                                            <path fill-rule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clip-rule="evenodd" />
                                        </svg>
                                    </span>
                                    <#if !realm.loginWithEmailAllowed>
                                        ${msg("username", "Username")}
                                    <#elseif !realm.registrationEmailAsUsername>
                                        ${msg("usernameOrEmail", "Username or Email")}
                                    <#else>
                                        ${msg("email", "Email")}
                                    </#if>
                                </label>

                                <div class="vp-input-container">
                                    <input tabindex="1" id="username" class="vp-input" name="username"
                                           value="${(login.username!'')}" type="text" autofocus autocomplete="username"
                                           placeholder="user@example.com"
                                           aria-invalid="<#if messagesPerField.existsError('username','password')>true</#if>"
                                           dir="ltr" />
                                </div>

                                <#if messagesPerField.existsError('username')>
                                    <span id="input-error-username" class="vp-field-error" aria-live="polite">
                                        ${kcSanitize(messagesPerField.get('username'))?no_esc}
                                    </span>
                                </#if>
                            </div>
                        </#if>

                        <!-- Password Field with Spotlight & Flashlight Morph Button -->
                        <div class="vp-form-group">
                            <label for="password" class="vp-label">
                                <span class="vp-label-icon">
                                    <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16">
                                        <path fill-rule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clip-rule="evenodd" />
                                    </svg>
                                </span>
                                ${msg("password", "Password")}
                            </label>

                            <div class="vp-input-container vp-password-wrapper" id="vpPasswordWrapper">
                                <!-- Interactive Spotlight Beam Overlay -->
                                <div class="vp-spotlight-layer" id="vpSpotlight" aria-hidden="true"></div>

                                <!-- Actual Password Input -->
                                <input tabindex="2" id="password" class="vp-input vp-password-input" name="password"
                                       type="password" autocomplete="current-password"
                                       placeholder="••••••••••••"
                                       aria-invalid="<#if messagesPerField.existsError('username','password')>true</#if>" />

                                <!-- Special Flashlight / Eye Morph Toggle Button -->
                                <button type="button" id="vpTogglePassword" class="vp-password-toggle-btn"
                                        aria-label="${msg('showPassword', 'Show password')}"
                                        title="Click to illuminate password (Wakes the owl & switches scene)">
                                    <span class="vp-toggle-icon-wrap" id="vpToggleIconWrap">
                                        <!-- Eye Icon (Day Mode / Owl Sleeping) -->
                                        <svg class="vp-icon-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                            <circle cx="12" cy="12" r="3" />
                                        </svg>
                                        <!-- Flashlight Torch Icon (Night Mode / Owl Awake / Shining) -->
                                        <svg class="vp-icon-torch" id="vpTorchIcon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                            <defs>
                                                <linearGradient id="torchBodyGrad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
                                                    <stop stop-color="#38bdf8" />
                                                    <stop offset="1" stop-color="#818cf8" />
                                                </linearGradient>
                                            </defs>
                                            <!-- Torch Barrel -->
                                            <path d="M17.5 4.5L19.5 6.5L12.5 13.5L10.5 11.5L17.5 4.5Z" fill="url(#torchBodyGrad)" />
                                            <!-- Torch Grip -->
                                            <path d="M11 12L8 15L9 16L6 19C5.2 19.8 3.8 19.8 3 19C2.2 18.2 2.2 16.8 3 16L6 13L7 14L10 11L11 12Z" fill="#94a3b8" />
                                            <!-- Torch Head / Lens -->
                                            <path d="M17 4L20 7L21.5 5.5L18.5 2.5L17 4Z" fill="#facc15" />
                                            <!-- Dynamic Light Beam Cone -->
                                            <path class="torch-beam" d="M19 3L23.5 0.5C24 0.2 24.5 0.8 24 1.2L21 5" stroke="#fef08a" stroke-width="2" stroke-linecap="round" opacity="0.9" />
                                            <circle cx="21" cy="3" r="3" fill="#fef08a" filter="drop-shadow(0 0 4px #facc15)" />
                                        </svg>
                                    </span>
                                </button>
                            </div>

                            <#if messagesPerField.existsError('username','password')>
                                <span id="input-error" class="vp-field-error" aria-live="polite">
                                    ${kcSanitize(messagesPerField.getFirstError('username','password'))?no_esc}
                                </span>
                            </#if>
                        </div>

                        <!-- Form Options: Remember Me & Forgot Password -->
                        <div class="vp-form-options">
                            <#if realm.rememberMe && !usernameHidden??>
                                <label class="vp-checkbox-label">
                                    <input tabindex="3" id="rememberMe" name="rememberMe" type="checkbox"
                                           class="vp-checkbox" <#if login.rememberMe??>checked</#if>>
                                    <span class="vp-checkbox-custom"></span>
                                    <span class="vp-checkbox-text">${msg("rememberMe", "Remember me")}</span>
                                </label>
                            <#else>
                                <div></div>
                            </#if>

                            <#if realm.resetPasswordAllowed>
                                <a tabindex="4" href="${url.loginResetCredentialsUrl}" class="vp-link vp-forgot-link">
                                    ${msg("doForgotPassword", "Forgot password?")}
                                </a>
                            </#if>
                        </div>

                        <!-- Submit Button with Vision Pro Pill Styling -->
                        <div class="vp-form-actions">
                            <input type="hidden" id="id-hidden-input" name="credentialId" <#if auth.selectedCredential?has_content>value="${auth.selectedCredential}"</#if>/>
                            <button tabindex="5" class="vp-btn-submit" name="login" id="kc-login" type="submit">
                                <span class="vp-btn-text">${msg("doLogIn", "Sign In")}</span>
                                <span class="vp-btn-arrow">
                                    <svg viewBox="0 0 20 20" fill="currentColor" width="18" height="18">
                                        <path fill-rule="evenodd" d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z" clip-rule="evenodd" />
                                    </svg>
                                </span>
                            </button>
                        </div>
                    </form>
                </#if>
            </div>
        </div>
    <#elseif section = "info">
        <#if realm.password && realm.registrationAllowed && !registrationDisabled??>
            <div class="vp-register-banner">
                <span class="vp-register-text">${msg("noAccount", "Don't have an account?")}</span>
                <a tabindex="6" href="${url.registrationUrl}" class="vp-link vp-register-link">${msg("doRegister", "Create an account")}</a>
            </div>
        </#if>
    <#elseif section = "socialProviders">
        <#if realm.password && social?? && social.providers?has_content>
            <div class="vp-social-section">
                <div class="vp-social-divider">
                    <span>${msg("identity-provider-login-label", "Or sign in with")}</span>
                </div>
                <div class="vp-social-grid">
                    <#list social.providers as p>
                        <a id="social-${p.alias}" class="vp-social-btn" href="${p.loginUrl}">
                            <#if p.iconClasses?has_content>
                                <i class="${p.iconClasses!}" aria-hidden="true"></i>
                            </#if>
                            <span>${p.displayName!}</span>
                        </a>
                    </#list>
                </div>
            </div>
        </#if>
    </#if>
</@layout.registrationLayout>
