/**
 * Haven Spatial UI Theme - Keycloak Controller
 * 60fps Hardware-Accelerated Interactive Experiences:
 * 1. 3D Spatial Card Tilt with Damped Lerp
 * 2. Password Visibility Toggle & Day/Night Scene Transition
 * 3. Flashlight Morph & Dynamic Radial Spotlight Illumination
 * 4. Interactive Owl Gaze Tracking & Breathing/Sleep Animation
 */

(function () {
  'use strict';

  // DOM Elements
  let vpBody, vpCard, vpScene, vpPasswordWrapper, passwordInput, vpTogglePassword;
  let vpSpotlight, vpTorchIcon, vpChipStatus, vpZzzContainer;
  let owlHead, owlPupilLeft, owlPupilRight, owlEyesSleep, owlEyesAwake;

  // State
  let isNightMode = false;
  let mouseX = window.innerWidth / 2;
  let mouseY = window.innerHeight / 2;
  let targetTiltX = 0;
  let targetTiltY = 0;
  let currentTiltX = 0;
  let currentTiltY = 0;

  function init() {
    vpBody = document.getElementById('vpBody') || document.body;
    vpCard = document.getElementById('vpCard');
    vpScene = document.getElementById('vpScene');
    vpPasswordWrapper = document.getElementById('vpPasswordWrapper');
    passwordInput = document.getElementById('password');
    vpTogglePassword = document.getElementById('vpTogglePassword');
    vpSpotlight = document.getElementById('vpSpotlight');
    vpTorchIcon = document.getElementById('vpTorchIcon');
    vpChipStatus = document.getElementById('vpChipStatus');
    vpZzzContainer = document.getElementById('vpZzzContainer');

    // Owl Elements
    owlHead = document.getElementById('owlHead');
    owlPupilLeft = document.getElementById('owlPupilLeft');
    owlPupilRight = document.getElementById('owlPupilRight');
    owlEyesSleep = document.getElementById('owlEyesSleep');
    owlEyesAwake = document.getElementById('owlEyesAwake');

    setupPasswordToggle();
    setupPointerListeners();
    setupSpotlightTracking();
    startAnimationLoop();
  }

  /**
   * Password Visibility Toggle:
   * Controls Password Input Reveal, Day/Night Scene Transition,
   * Owl Sleep/Wakeup, and Eye/Flashlight Icon Morphing.
   */
  function setupPasswordToggle() {
    if (!vpTogglePassword || !passwordInput) return;

    vpTogglePassword.addEventListener('click', function (e) {
      e.preventDefault();
      isNightMode = !isNightMode;

      if (isNightMode) {
        // Reveal Password & Switch to Night Mode
        passwordInput.type = 'text';
        vpBody.classList.remove('day-mode');
        vpBody.classList.add('night-mode');
        
        if (vpChipStatus) {
          vpChipStatus.textContent = 'Cosmic Night · Owl Awake';
        }
        
        // Initial spotlight center position
        if (vpPasswordWrapper) {
          const rect = vpPasswordWrapper.getBoundingClientRect();
          vpPasswordWrapper.style.setProperty('--beam-x', `${rect.width * 0.4}px`);
          vpPasswordWrapper.style.setProperty('--beam-y', `${rect.height * 0.5}px`);
        }
      } else {
        // Hide Password & Switch back to Day Mode
        passwordInput.type = 'password';
        vpBody.classList.remove('night-mode');
        vpBody.classList.add('day-mode');
        
        if (vpChipStatus) {
          vpChipStatus.textContent = 'Day Ambient · Sleeping';
        }

        // Reset owl gaze and flashlight angle
        resetOwlGaze();
        if (vpPasswordWrapper) {
          vpPasswordWrapper.style.removeProperty('--torch-angle');
        }
      }
    });
  }

  /**
   * Spotlight beam & Flashlight pointing:
   * Follows mouse across the password field and calculates
   * dynamic flashlight angle.
   */
  function setupSpotlightTracking() {
    if (!vpPasswordWrapper) return;

    const updateSpotlight = (clientX, clientY) => {
      const rect = vpPasswordWrapper.getBoundingClientRect();
      const relX = clientX - rect.left;
      const relY = clientY - rect.top;

      // Update spotlight radial-gradient center
      vpPasswordWrapper.style.setProperty('--beam-x', `${relX}px`);
      vpPasswordWrapper.style.setProperty('--beam-y', `${relY}px`);

      // Calculate angle from flashlight toggle button to spotlight center
      if (isNightMode && vpTogglePassword) {
        const toggleRect = vpTogglePassword.getBoundingClientRect();
        const toggleCenterX = toggleRect.left + toggleRect.width / 2 - rect.left;
        const toggleCenterY = toggleRect.top + toggleRect.height / 2 - rect.top;

        const deltaX = relX - toggleCenterX;
        const deltaY = relY - toggleCenterY;
        const angleRad = Math.atan2(deltaY, deltaX);
        let angleDeg = angleRad * (180 / Math.PI);

        // Map angle so flashlight tilts gracefully (around -30deg to +30deg)
        let clampedAngle = Math.max(-32, Math.min(32, angleDeg + 180));
        vpPasswordWrapper.style.setProperty('--torch-angle', `${clampedAngle}deg`);
      }
    };

    vpPasswordWrapper.addEventListener('mousemove', function (e) {
      updateSpotlight(e.clientX, e.clientY);
    });

    vpPasswordWrapper.addEventListener('touchmove', function (e) {
      if (e.touches && e.touches[0]) {
        updateSpotlight(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });
  }

  /**
   * Pointer listeners for 3D card tilt & Owl gaze tracking
   */
  function setupPointerListeners() {
    window.addEventListener('mousemove', function (e) {
      mouseX = e.clientX;
      mouseY = e.clientY;

      const centerX = window.innerWidth / 2;
      const centerY = window.innerHeight / 2;

      // Card 3D tilt angles (subtle 2 to 3 degrees for Haven realism)
      const normX = (mouseX - centerX) / centerX;
      const normY = (mouseY - centerY) / centerY;

      targetTiltY = normX * 3.0; // horizontal tilt
      targetTiltX = -normY * 2.2; // vertical tilt

      // Update Owl gaze when awake
      if (isNightMode) {
        updateOwlGaze(mouseX, mouseY);
      }
    });

    window.addEventListener('mouseleave', function () {
      targetTiltX = 0;
      targetTiltY = 0;
      if (isNightMode) {
        resetOwlGaze();
      }
    });
  }

  /**
   * Interactive Owl Gaze Tracking:
   * Smoothly moves pupils and head toward pointer coordinates
   */
  function updateOwlGaze(pointerX, pointerY) {
    if (!owlHead || !owlPupilLeft || !owlPupilRight) return;

    const owlRect = owlHead.getBoundingClientRect();
    const owlCenterX = owlRect.left + owlRect.width / 2;
    const owlCenterY = owlRect.top + owlRect.height / 2;

    const deltaX = pointerX - owlCenterX;
    const deltaY = pointerY - owlCenterY;
    const dist = Math.hypot(deltaX, deltaY);

    // Max pupil movement radius in pixels
    const maxPupilOffset = 6.5;
    const pupilMove = Math.min(maxPupilOffset, dist * 0.015);
    const pupilAngle = Math.atan2(deltaY, deltaX);

    const pupilX = Math.cos(pupilAngle) * pupilMove;
    const pupilY = Math.sin(pupilAngle) * pupilMove;

    owlPupilLeft.style.transform = `translate(${pupilX.toFixed(2)}px, ${pupilY.toFixed(2)}px)`;
    owlPupilRight.style.transform = `translate(${pupilX.toFixed(2)}px, ${pupilY.toFixed(2)}px)`;

    // Subtle head tilt toward pointer
    const maxHeadAngle = 4.5;
    const headTilt = Math.max(-maxHeadAngle, Math.min(maxHeadAngle, (deltaX / window.innerWidth) * 9));
    const headShiftX = Math.max(-3, Math.min(3, deltaX * 0.008));
    const headShiftY = Math.max(-2, Math.min(2, deltaY * 0.005));

    owlHead.style.transform = `translate(${headShiftX.toFixed(2)}px, ${headShiftY.toFixed(2)}px) rotate(${headTilt.toFixed(2)}deg)`;
  }

  function resetOwlGaze() {
    if (owlPupilLeft) owlPupilLeft.style.transform = 'translate(0px, 0px)';
    if (owlPupilRight) owlPupilRight.style.transform = 'translate(0px, 0px)';
    if (owlHead) owlHead.style.transform = 'translate(0px, 0px) rotate(0deg)';
  }

  /**
   * 60fps Animation Loop with Damped Interpolation (Lerp)
   */
  function startAnimationLoop() {
    function animate() {
      // Damped Lerp for Card Tilt
      currentTiltX += (targetTiltX - currentTiltX) * 0.085;
      currentTiltY += (targetTiltY - currentTiltY) * 0.085;

      if (vpCard) {
        vpCard.style.transform = `perspective(1400px) rotateX(${currentTiltX.toFixed(2)}deg) rotateY(${currentTiltY.toFixed(2)}deg) translateZ(0)`;
      }

      requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);
  }

  // Initialize once DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
