import { Module } from "@nestjs/common";
import { HouseholdController } from "./household.controller";
import { HouseholdService } from "./household.service";
import { HouseholdInvitesController } from "./household-invites.controller";
import { HouseholdInvitesService } from "./household-invites.service";

@Module({
	controllers: [HouseholdController, HouseholdInvitesController],
	providers: [HouseholdService, HouseholdInvitesService],
})
export class HouseholdModule {}
