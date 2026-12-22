-- AlterTable
ALTER TABLE `room_members` MODIFY `status` ENUM('ONLINE', 'OFFLINE', 'PENDING') NOT NULL DEFAULT 'ONLINE';

-- AlterTable
ALTER TABLE `room_settings` ADD COLUMN `allowMemberControl` BOOLEAN NOT NULL DEFAULT false;
