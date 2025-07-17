const parcelSize = require('./parcelSize');
const parcelContour = require('./parcelContour');
const zoningCompliance = require('./zoningCompliance');
const clearanceOfObstacles = require('./clearanceOfObstacles');
const surroundingTopography = require('./surroundingTopography');
const energyCostEfficiency = require('./energyCostEfficiency');
const powerGridIntegration = require('./powerGridIntegration');
const soilComposition = require('./soilComposition');

const evaluationCriteria = {
  'Parcel Size': parcelSize.evaluateParcelSizeWithDetails,
  'Parcel Contour': parcelContour.evaluateParcelContourWithDetails,
  'Zoning Compliance': zoningCompliance.evaluateZoningComplianceWithDetails,
  'Clearance of Obstacles': clearanceOfObstacles.evaluateClearanceOfObstaclesWithDetails,
  'Surrounding Topography': surroundingTopography.evaluateSurroundingTopographyWithDetails,
  'Energy Cost Efficiency': energyCostEfficiency.evaluateEnergyCostEfficiencyWithDetails,
  'Power Grid Integration': powerGridIntegration.evaluatePowerGridIntegrationWithDetails,
  'Soil Composition': soilComposition.evaluateSoilCompositionWithDetails
};

module.exports = {
  // Evaluation functions
  evaluateParcelSize: parcelSize.evaluateParcelSize,
  evaluateParcelContour: parcelContour.evaluateParcelContour,
  evaluateZoningCompliance: zoningCompliance.evaluateZoningCompliance,
  evaluateClearanceOfObstacles: clearanceOfObstacles.evaluateClearanceOfObstacles,
  evaluateSurroundingTopography: surroundingTopography.evaluateSurroundingTopography,
  evaluateEnergyCostEfficiency: energyCostEfficiency.evaluateEnergyCostEfficiency,
  evaluatePowerGridIntegration: powerGridIntegration.evaluatePowerGridIntegration,
  evaluateSoilComposition: soilComposition.evaluateSoilComposition,
  // Detailed evaluators
  evaluateParcelSizeWithDetails: parcelSize.evaluateParcelSizeWithDetails,
  evaluateParcelContourWithDetails: parcelContour.evaluateParcelContourWithDetails,
  evaluateZoningComplianceWithDetails: zoningCompliance.evaluateZoningComplianceWithDetails,
  evaluateClearanceOfObstaclesWithDetails: clearanceOfObstacles.evaluateClearanceOfObstaclesWithDetails,
  evaluateSurroundingTopographyWithDetails: surroundingTopography.evaluateSurroundingTopographyWithDetails,
  evaluateEnergyCostEfficiencyWithDetails: energyCostEfficiency.evaluateEnergyCostEfficiencyWithDetails,
  evaluatePowerGridIntegrationWithDetails: powerGridIntegration.evaluatePowerGridIntegrationWithDetails,
  evaluateSoilCompositionWithDetails: soilComposition.evaluateSoilCompositionWithDetails,
  // Helpers
  countObstacles: clearanceOfObstacles.countObstacles,
  // Criteria map
  evaluationCriteria,
  // Export pools for external use if needed
  obstaclePool: clearanceOfObstacles.obstaclePool,
  parcelSizePool: parcelSize.parcelSizePool,
  parcelContourPool: parcelContour.parcelContourPool,
  zoningPool: zoningCompliance.zoningPool,
  topographyPool: surroundingTopography.topographyPool,
  energyPool: energyCostEfficiency.energyPool,
  powerGridPool: powerGridIntegration.powerGridPool,
  soilPool: soilComposition.soilPool
}; 